class_name Look
extends RefCounted
## How Nova Shift looks: warm black space, pale stone, smoked glass, and one warm living
## light. Colour always means something: ember is Nova, mint the way out, amber keys, rose
## a guardian's light, chalk what you can't touch yet.

const SPACE := Color("0b0c0a")
const STONE := Color("cfc8b8")
const GLASS := Color("8f9c92")
const GUARDIAN := Color("4a3a3c")
const EMBER := Color("ff7a2f")
const EMBER_DEEP := Color("b8431a")
const GLOW := Color("ffb46b")
const EYE := Color("fff1d6")
const MINT := Color("a9ecc9")
const AMBER := Color("f0b545")
const ROSE := Color("f0647c")
const CHALK := Color("e9e6da")

## The haze behind each world: low, high, how many stars show.
const HAZE := {
	1: [Color("0b0a08"), Color("2a2318"), 0.4],
	2: [Color("10150d"), Color("39452c"), 0.5],
	3: [Color("0c1512"), Color("284c3f"), 0.8],
	4: [Color("16120c"), Color("584830"), 1.0],
}

const STONE_SHADER := preload("res://shaders/stone.gdshader")
const GLASS_SHADER := preload("res://shaders/glass.gdshader")
const FRAME_SHADER := preload("res://shaders/frame.gdshader")
const HALO_SHADER := preload("res://shaders/halo.gdshader")
const GLOW_SHADER := preload("res://shaders/glow.gdshader")


static func ease_to(now: float, goal: float, speed: float, dt: float) -> float:
	return goal + (now - goal) * exp(-speed * dt)


static func material(shader: Shader, values := {}) -> ShaderMaterial:
	var m := ShaderMaterial.new()
	m.shader = shader
	for key: String in values:
		m.set_shader_parameter(key, values[key])
	return m


static func mesh(shape: Mesh, look: Material, shadow := false) -> MeshInstance3D:
	var node := MeshInstance3D.new()
	node.mesh = shape
	node.material_override = look
	node.cast_shadow = (
		GeometryInstance3D.SHADOW_CASTING_SETTING_ON
		if shadow
		else GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	)
	return node


static func glow(color: Color, power := 1.0) -> ShaderMaterial:
	return material(GLOW_SHADER, {"tint": color, "power": power})


## A patch of light that always faces the camera.
class Halo extends MeshInstance3D:
	var tint: Color

	func _init(color: Color, size := 1.0, strength := 1.0) -> void:
		mesh = Shapes.quad()
		tint = Color(color, strength)
		material_override = Look.material(HALO_SHADER, {"tint": tint})
		cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		sorting_offset = 2.0
		scale = Vector3.ONE * size

	func shine(strength: float) -> void:
		visible = strength > 0.01
		if absf(tint.a - strength) < 0.002:
			return
		tint.a = strength
		(material_override as ShaderMaterial).set_shader_parameter("tint", tint)
