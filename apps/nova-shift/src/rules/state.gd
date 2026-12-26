class_name State
extends RefCounted
## One moment of a room. Never changed once made: every act gives a new one.

var stage := 0
var at := Vector4i.ZERO
var dim := 1
## Quarter turns the room has made.
var turn := 0
## -1 he falls down, 1 he falls up.
var fall := -1
## Phase: one layer thick along the hidden axis, until he leaves 4D.
var thin := false
var beat := 0
## Steps left before time moves again.
var held := 0
## One bit for each key he has.
var keys := 0
var shifts := 0
var powers := Vector4i.ZERO
var moves := 0
var used_shifts := 0
var used_powers := 0
var won := false


func copy() -> State:
	var s := State.new()
	s.stage = stage
	s.at = at
	s.dim = dim
	s.turn = turn
	s.fall = fall
	s.thin = thin
	s.beat = beat
	s.held = held
	s.keys = keys
	s.shifts = shifts
	s.powers = powers
	s.moves = moves
	s.used_shifts = used_shifts
	s.used_powers = used_powers
	s.won = won
	return s


## Everything, as numbers. The tests hold it against what the TypeScript rules say.
func line() -> Array:
	return [
		stage, at.x, at.y, at.z, at.w, dim, turn, fall, int(thin), beat, held, keys, shifts,
		powers.x, powers.y, powers.z, powers.w, moves, used_shifts, used_powers, int(won),
	]
