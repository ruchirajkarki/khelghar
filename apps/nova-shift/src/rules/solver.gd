class_name Solver
extends RefCounted
## The best way from one moment to the end of its stage: the fewest shifts and powers
## first, then the fewest moves. The same search as packages/nova-shift/src/solver.ts, cut
## into slices so a phone never has to wait for it, and done as soon as it is back on the
## best way that the TypeScript one found.

var room: Room
var first: State
## The acts, once `done`. Empty when there is no way.
var acts := PackedInt32Array()
var done := false

## Places on the known best way: the key without what is left to spend -> [state, acts after].
var _known := {}
var _seen := {}
## Each node is [state, index of the node before it, act, is it the end].
var _nodes: Array = []
## Nodes by the moves it took to reach them. `_later` costs one shift or power more.
var _queue: Array[PackedInt32Array] = []
var _later: Array[PackedInt32Array] = []
var _moves := 0
var _next := 0


func _init(r: Room, from: State) -> void:
	room = r
	first = from
	_nodes.append([from, -1, -1, false])
	_queue = [PackedInt32Array([0])]


## Walks the best way once, to know every place on it that belongs to this stage.
func _learn() -> void:
	var s := Rules.begin(room)
	for i in room.way.size():
		if s.stage == first.stage:
			_known[_key(s)] = [s, i]
		s = Rules.act(room, s, room.way[i]).state


## Searches for about this long, in microseconds. Below zero: until it is done.
func run(time: int) -> bool:
	if _known.is_empty():
		_learn()
	var stop := Time.get_ticks_usec() + time
	while not done:
		if time >= 0 and Time.get_ticks_usec() > stop:
			return false
		_one()
	return true


func _one() -> void:
	if _moves >= _queue.size():
		if _later.is_empty():
			done = true
			return
		_queue = _later
		_later = []
		_moves = 0
		_next = 0
		return
	if _next >= _queue[_moves].size():
		_moves += 1
		_next = 0
		return
	var index := _queue[_moves][_next]
	_next += 1
	var node: Array = _nodes[index]
	if node[3]:
		while node[1] >= 0:
			acts.append(node[2])
			node = _nodes[node[1]]
		acts.reverse()
		done = true
		return
	var s: State = node[0]
	var id := _key(s)
	if _known.has(id) and _enough(s, _known[id][0]):
		_join(index, _known[id][1])
		return
	id = _full(id, s)
	if _seen.has(id):
		return
	_seen[id] = true
	for what in Rules.choices(room, s):
		var o := Rules.act(room, s, what)
		if not o.ok or o.has("hit"):
			continue
		var free := what < Rules.SHIFT
		var into := _queue if free else _later
		var at := _moves + (1 if free else 0)
		while into.size() <= at:
			into.append(PackedInt32Array())
		into[at].append(_nodes.size())
		_nodes.append([o.state, index, what, o.state.won or o.state.stage != first.stage])


## Has he got as much left as he had here on the known way?
func _enough(s: State, was: State) -> bool:
	return (
		s.shifts >= was.shifts and s.powers.x >= was.powers.x and s.powers.y >= was.powers.y
		and s.powers.z >= was.powers.z and s.powers.w >= was.powers.w
	)


## Back on the known way: the acts to get here, and the rest of this stage from there.
func _join(index: int, from: int) -> void:
	var node: Array = _nodes[index]
	var s: State = node[0]
	while node[1] >= 0:
		acts.append(node[2])
		node = _nodes[node[1]]
	acts.reverse()
	for i in range(from, room.way.size()):
		acts.append(room.way[i])
		var o := Rules.act(room, s, room.way[i])
		s = o.state
		if s.won or s.stage != first.stage:
			break
	done = true


func _full(k: int, s: State) -> int:
	var stage := room.stages[s.stage]
	if stage.free:
		return k
	k = k * (stage.shifts + 1) + s.shifts
	for i in 4:
		k = k * (stage.powers[i] + 1) + s.powers[i]
	return k


## One number for everything that can change what happens next.
func _key(s: State) -> int:
	var size := room.size
	var stage := room.stages[s.stage]
	var k := s.at.x + size.x * (s.at.y + size.y * (s.at.z + size.z * s.at.w))
	k = k * 4 + s.dim - 1
	k = k * 4 + s.turn
	k = k * 2 + (1 if s.fall > 0 else 0)
	k = k * 2 + int(s.thin)
	k = k * stage.cycle + s.beat
	k = k * (Rules.PAUSE_BEATS + 1) + s.held
	k = (k << stage.keys.size()) + s.keys
	if stage.follower >= 0:
		k = k * (size.x + 1) + s.foe + 1
	# The echo only matters for the plates it will stand on.
	for i in stage.echo:
		var n := s.trail.size() - 1 - i
		for hatch in stage.hatches:
			k = k * 2 + (int(Rules.body_of(s.trail[n]).holds(hatch.plate)) if n >= 0 else 0)
	return k


## Searches on a thread of its own, so the picture never waits. `ready` hears about it on
## the main thread. Where there are no threads, as in a browser, call run() bit by bit.
func start(ready: Callable) -> void:
	WorkerThreadPool.add_task(func() -> void:
		run(-1)
		if ready.is_valid():
			ready.call_deferred(self))
