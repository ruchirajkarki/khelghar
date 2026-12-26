// Unpacks the bird for thumb.py: points at rest, uv, shade and triangles.
//
//   node thumb.mjs <bird.json>
import fs from "node:fs";
import * as THREE from "three";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

globalThis.self = globalThis;
const file = new URL("../../../public/models/skyherd/bird.glb", import.meta.url);
const b = fs.readFileSync(file);
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const g = await loader.parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), "");
g.scene.updateMatrixWorld(true);
const out = { o: [], uv: [], col: [], idx: [] };
const v = new THREE.Vector3();
// How the packer spread the uv: SPREAD.bird in src/app/skyherd/assets.ts.
const packed = 65535 / 16383;
g.scene.traverse((m) => {
  if (!m.isMesh) return;
  m.skeleton?.update();
  const a = m.geometry.attributes;
  const first = out.o.length / 3;
  for (let i = 0; i < a.position.count; i++) {
    m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld);
    out.o.push(v.x, v.y, v.z);
    out.uv.push(a.uv.getX(i) * packed * 0.9981, a.uv.getY(i) * packed * 0.9998);
    out.col.push(a.color.getX(i), a.color.getY(i), a.color.getZ(i));
  }
  for (const i of m.geometry.index.array) out.idx.push(first + i);
});
fs.writeFileSync(process.argv[2], JSON.stringify(out));
