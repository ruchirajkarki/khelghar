extends Node
## What the player has set, kept on this device, apart from the save.

signal changed

const FILE := "user://settings.cfg"

class Quality:
	var scale := 1.0
	var glow := true
	var shadow := true
	var lamp := false
	var msaa := Viewport.MSAA_2X
	var dust := 150

	func _init(s: float, g: bool, sh: bool, l: bool, m: Viewport.MSAA, d: int) -> void:
		scale = s
		glow = g
		shadow = sh
		lamp = l
		msaa = m
		dust = d

const NAMES := ["low", "medium", "high"]
var levels: Array[Quality] = [
	Quality.new(0.6, false, true, false, Viewport.MSAA_DISABLED, 70),
	Quality.new(0.8, true, true, false, Viewport.MSAA_2X, 140),
	Quality.new(1.0, true, true, true, Viewport.MSAA_4X, 260),
]

var sound := true
var music := 0.8
var effects := 0.8
var voice := 1.0
## -1 is automatic.
var picture := -1
## What automatic came down to here.
var found := -1
## A share of the picture's points, lowered when even that is too much.
var share := 1.0
var buzz := true
var touch := false


func _ready() -> void:
	touch = DisplayServer.is_touchscreen_available()
	if OS.has_feature("web"):
		touch = JavaScriptBridge.eval("matchMedia('(pointer: coarse)').matches", true) == true
	if OS.has_environment("NOVA_TOUCH"):
		touch = true
	var file := ConfigFile.new()
	if file.load(FILE) == OK:
		sound = file.get_value("sound", "on", sound)
		music = clampf(file.get_value("sound", "music", music), 0, 1)
		effects = clampf(file.get_value("sound", "effects", effects), 0, 1)
		voice = clampf(file.get_value("sound", "voice", voice), 0, 1)
		picture = clampi(file.get_value("picture", "level", picture), -1, 2)
		found = clampi(file.get_value("picture", "found", found), -1, 2)
		buzz = file.get_value("touch", "buzz", buzz)
	if found < 0:
		found = 1 if touch or OS.has_feature("web") else 2
	apply()


func save() -> void:
	var file := ConfigFile.new()
	file.set_value("sound", "on", sound)
	file.set_value("sound", "music", music)
	file.set_value("sound", "effects", effects)
	file.set_value("sound", "voice", voice)
	file.set_value("picture", "level", picture)
	file.set_value("picture", "found", found)
	file.set_value("touch", "buzz", buzz)
	file.save(FILE)
	apply()
	changed.emit()


func level() -> int:
	return found if picture < 0 else picture


func quality() -> Quality:
	return levels[level()]


func apply() -> void:
	var view := get_viewport()
	var q := quality()
	view.msaa_3d = q.msaa
	view.scaling_3d_scale = clampf(q.scale * share, 0.35, 1)


## The picture is too slow here. First fewer points, then a simpler picture.
func lighter() -> void:
	if share > 0.7:
		share -= 0.15
		apply()
	elif picture < 0 and found > 0:
		found -= 1
		share = 1
		save()


func shake(ms: int) -> void:
	if buzz and touch:
		Input.vibrate_handheld(ms)
