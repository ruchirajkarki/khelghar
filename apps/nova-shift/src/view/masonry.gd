class_name Masonry
extends RefCounted
## Walls and floors laid from a kit of sculpted stones, one mesh for each wall.

const KIT := preload("res://art/real/stones.glb")
## How long each stone of the kit is, in cells.
const LONG := [3, 3, 2, 2, 1, 1]

static var _stones: Array[Mesh] = []


static func _kit() -> Array[Mesh]:
	if _stones.is_empty():
		var all := KIT.instantiate()
		for i in LONG.size():
			_stones.append((all.find_child("stone%d" % i, true, false) as MeshInstance3D).mesh)
		all.free()
	return _stones


## A wall of this many cells, round its own middle.
static func wall(wide: int, tall: int, seed_: int) -> ArrayMesh:
	var random := RandomNumberGenerator.new()
	random.seed = seed_ * 7919 + wide * 31 + tall
	var at := PackedVector3Array()
	var normal := PackedVector3Array()
	var tangent := PackedFloat32Array()
	var uv := PackedVector2Array()
	var colour := PackedColorArray()
	var index := PackedInt32Array()
	var last := -1
	for row in tall:
		var x := 0
		while x < wide:
			var left := wide - x
			# A short one first in every other row, so no two joints meet.
			var most := mini(3, left)
			if x == 0 and row % 2 and wide > 2:
				most = 2 if wide != 4 else 1
			elif left == 4:
				most = 2
			var some: Array[int] = []
			for i in LONG.size():
				if LONG[i] == most and i != last:
					some.append(i)
			var which: int = some[random.randi() % some.size()]
			last = which
			var turned := random.randf() < 0.5
			var basis := Basis(Vector3.BACK, PI if turned else 0.0)
			basis = basis.rotated(Vector3.BACK, random.randfn(0, 0.006)).rotated(Vector3.UP, random.randfn(0, 0.012))
			var place := Vector3(
				x + most / 2.0 - wide / 2.0, row + 0.5 - tall / 2.0 + random.randfn(0, 0.012), random.randf_range(-0.07, 0.07)
			)
			var shade := random.randf_range(0.82, 1.1)
			var warm := random.randf_range(-0.05, 0.05)
			var tint := Color(shade * (1 + warm), shade, shade * (1 - warm))
			_lay(_kit()[which], Transform3D(basis, place), tint, at, normal, tangent, uv, colour, index)
			x += most
	var a := []
	a.resize(Mesh.ARRAY_MAX)
	a[Mesh.ARRAY_VERTEX] = at
	a[Mesh.ARRAY_NORMAL] = normal
	a[Mesh.ARRAY_TANGENT] = tangent
	a[Mesh.ARRAY_TEX_UV] = uv
	a[Mesh.ARRAY_COLOR] = colour
	a[Mesh.ARRAY_INDEX] = index
	var mesh := ArrayMesh.new()
	mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, a)
	return mesh


static func _lay(
	stone: Mesh, to: Transform3D, tint: Color, at: PackedVector3Array, normal: PackedVector3Array,
	tangent: PackedFloat32Array, uv: PackedVector2Array, colour: PackedColorArray, index: PackedInt32Array
) -> void:
	var from := stone.surface_get_arrays(0)
	var base := at.size()
	at.append_array(to * (from[Mesh.ARRAY_VERTEX] as PackedVector3Array))
	uv.append_array(from[Mesh.ARRAY_TEX_UV])
	var t: PackedFloat32Array = from[Mesh.ARRAY_TANGENT]
	var i := 0
	for n: Vector3 in from[Mesh.ARRAY_NORMAL]:
		normal.append(to.basis * n)
		var side := to.basis * Vector3(t[i], t[i + 1], t[i + 2])
		tangent.append_array([side.x, side.y, side.z, t[i + 3]])
		colour.append(tint)
		i += 4
	# Nobody ever sees the backs.
	var all: PackedInt32Array = from[Mesh.ARRAY_INDEX]
	for n in range(0, all.size(), 3):
		if normal[base + all[n]].z > -0.7 or normal[base + all[n + 1]].z > -0.7:
			index.append_array([base + all[n], base + all[n + 1], base + all[n + 2]])
