extends Node
## Draws Nova for the app's icon: xvfb-run godot res://tools/icon.tscn, then tools/icon.py

func _ready() -> void:
	var view := SubViewport.new()
	view.size = Vector2i(1024, 1024)
	view.transparent_bg = true
	view.msaa_3d = Viewport.MSAA_8X
	view.own_world_3d = true
	view.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	add_child(view)
	var env := Environment.new()
	env.background_mode = Environment.BG_CLEAR_COLOR
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color("ffb890")
	env.ambient_light_energy = 0.35
	var world := WorldEnvironment.new()
	world.environment = env
	view.add_child(world)
	var sun := DirectionalLight3D.new()
	sun.basis = Basis.looking_at(Vector3(0.7, -1.1, -0.9))
	sun.light_energy = 1.1
	view.add_child(sun)
	var s := Rules.begin(Game.menu_room)
	s.dim = 3
	var show := Show.new(Game.menu_room, s)
	show.at = Vector3.ZERO
	var nova := NovaBody.new()
	view.add_child(nova)
	var camera := Camera3D.new()
	camera.fov = 20
	camera.position = Vector3(0, 0.25, 9.4)
	view.add_child(camera)
	await get_tree().process_frame
	nova.update(show, 0.016, camera)
	nova._turner.rotation.y = 0.32
	nova._outline.hide()
	nova._halo.hide()
	nova.lamp.hide()
	for twin in nova._twins:
		twin.hide()
	await get_tree().process_frame
	await RenderingServer.frame_post_draw
	view.get_texture().get_image().save_png("/tmp/nova-icon.png")
	get_tree().quit()
