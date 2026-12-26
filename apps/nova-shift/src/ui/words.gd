class_name Words
extends RefCounted
## Everything the game says that isn't a story: how to play, hints and refusals.

const WORLDS := {
	1: ["The Line", "There is only ahead"],
	2: ["The Flat", "There is an up"],
	3: ["The Deep", "Step off the page"],
	4: ["The Open", "The walls were never closed"],
}

## One line on how, in the first room that needs it: with keys, with the joystick, and by
## tapping where that is something else.
const HOW := {
	"ahead": ["The left and right arrows move you.", "The joystick moves you, left and right.", "Tap where you want to go."],
	"count": [
		"Time moves one beat with each of your steps. The down arrow waits.",
		"Time moves one beat with each of your steps. Pull the joystick down to wait.",
		"Time moves one beat with each of your steps. Tap Nova to wait.",
	],
	"hold-still": [
		"Space holds time still for four of your steps.",
		"The round button holds time still for four of your steps.",
	],
	"up": [
		"Press 2 to unfold into 2D, or hold it to look first.",
		"Swipe up the middle of the screen to unfold into 2D. Drag slowly to look first.",
	],
	"thin": [
		"Press 1 to fold down to a line, 2 to unfold again.",
		"Swipe down to fold to a line, up to unfold again.",
	],
	"ceiling": ["Space turns up and down over.", "The round button turns up and down over."],
	"off-the-page": [
		"Press 3 to step off the page. Then all four arrows move you. Drag to lean the view.",
		"Swipe up to step off the page. Then the joystick goes all four ways.",
		"Swipe up to step off the page. Then tap anywhere on the floor.",
	],
	"turn": [
		"In 3D, Space turns the room by a quarter. The dashed sheet shows what you would keep.",
		"In 3D, the round button turns the room by a quarter. The dashed sheet shows what you would keep.",
	],
	"passing": [
		"Press 4. Then Q and E move you through the layers.",
		"Swipe up into 4D. Then drag up and down the stack of layers on the right.",
	],
	"drifter": [
		"Press 4. The red mark on the stack is the layer it is in. Walk past while you are at the other end.",
		"Swipe up into 4D. The red mark on the stack is the layer it is in. Walk past while you are at the other end.",
	],
	"between": [
		"Space makes you one layer thin, for as long as you stay in 4D.",
		"The round button makes you one layer thin, for as long as you stay in 4D.",
	],
}

## When a guardian cracks, by how many times are left.
const MORE := ["", "Once more.", "It cracked. Twice more.", "It cracked. Three more."]

## The key for each act, in the order of Rules.
const KEYS := {
	Rules.RIGHT: "Right arrow", Rules.LEFT: "Left arrow", Rules.FAR: "Up arrow", Rules.NEAR: "Down arrow",
	Rules.ANA: "E", Rules.KATA: "Q", Rules.WAIT: "X", Rules.POWER: "Space",
	Rules.SHIFT + 1: "1", Rules.SHIFT + 2: "2", Rules.SHIFT + 3: "3", Rules.SHIFT + 4: "4",
}

const _DIM := ["", "a line", "2D", "3D", "4D"]
const _WAY := [
	"right", "left", "away from you", "towards you", "up through the layers",
	"down through the layers", "",
]
const _POWER := [
	"Hold time still, now.", "Turn gravity over here.", "Turn the room here.",
	"Phase, so you are one layer thin.",
]


static func how(id: String) -> String:
	var ways: Array = HOW.get(id, [""])
	return ways[mini(Settings.hands(), ways.size() - 1)]


## The next thing to do, from the best way on. Empty means there is none.
static func hint(acts: PackedInt32Array, s: State, sure := true) -> String:
	if acts.is_empty() and not sure:
		return "I can't find a way on from here. Undo a few steps, or start again."
	if acts.is_empty():
		return "There is no way on from here with what you have left. Undo a few steps, or start again."
	var what := acts[0]
	if what == Rules.POWER:
		return _POWER[s.dim - 1]
	if what > Rules.SHIFT:
		var to := what - Rules.SHIFT
		return ("Unfold into %s right here." if to > s.dim else "Fold down to %s right here.") % _DIM[to]
	var times := 1
	while times < acts.size() and acts[times] == what:
		times += 1
	if what == Rules.WAIT:
		return "Wait here for %d beats." % times if times > 1 else "Wait here a beat."
	return "Go %d steps %s." % [times, _WAY[what]] if times > 1 else "One step %s." % _WAY[what]


## Only what the picture doesn't already show. A wall needs no words.
static func no(why: String, what: int, s: State) -> String:
	if why == Rules.SEEN:
		return "The light would be on you."
	if what < Rules.SHIFT:
		return "There is nothing down there to land on." if why == Rules.DROP else ""
	if what == Rules.POWER:
		if why == Rules.DROP:
			return "There is nothing up there to land on."
		return "None left. Undo gives one back." if why == Rules.SPENT else ""
	var to := what - Rules.SHIFT
	match why:
		Rules.SPENT:
			return "No shifts left. Undo gives one back."
		Rules.TIGHT:
			return "Something is in the way of being %s here." % _DIM[to]
		Rules.DROP:
			return "There would be nothing under your feet here."
	return "" if to == s.dim else "This room has no %dD." % to
