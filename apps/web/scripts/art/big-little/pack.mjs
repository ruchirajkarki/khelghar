// pack.mjs <raw folder> <public folder> [only-prefix]: squeeze the built pieces into what the game loads.
// Needs meshoptimizer: `npm i meshoptimizer` in a scratch folder and point MESHOPT at it.
//
// A file is: length of the header (u32), the header as JSON, then the buffers it lists.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { inflateRawSync } from "node:zlib";

const { MeshoptEncoder, MeshoptSimplifier } = await import(process.env.MESHOPT ?? "meshoptimizer");
await MeshoptEncoder.ready;
await MeshoptSimplifier.ready;
const [, , raw, pub, only = ""] = process.argv;
const out = `${pub}/models/big-little`;
mkdirSync(out, { recursive: true });
let total = 0;

/** Just enough of the .npz format. */
function npz(path) {
  const b = readFileSync(path);
  const arrays = {};
  let end = b.length - 22;
  while (b.readUInt32LE(end) !== 0x06054b50) end--;
  let p = b.readUInt32LE(end + 16);
  for (let n = b.readUInt16LE(end + 10); n > 0; n--) {
    const method = b.readUInt16LE(p + 10);
    const size = b.readUInt32LE(p + 20);
    const nl = b.readUInt16LE(p + 28);
    const at = b.readUInt32LE(p + 42);
    const name = b.toString("utf8", p + 46, p + 46 + nl).replace(".npy", "");
    const from = at + 30 + b.readUInt16LE(at + 26) + b.readUInt16LE(at + 28);
    let d = b.subarray(from, from + size);
    if (method) d = inflateRawSync(d);
    const hl = d.readUInt16LE(8);
    const head = d.toString("latin1", 10, 10 + hl);
    const type = /'descr': '([^']+)'/.exec(head)[1];
    const shape = /\(([^)]*)\)/
      .exec(head)[1]
      .split(",")
      .filter((x) => x.trim())
      .map(Number);
    const body = Uint8Array.from(d.subarray(10 + hl)).buffer;
    const kind = { "<f4": Float32Array, "<u4": Uint32Array, "|u1": Uint8Array }[type];
    arrays[name] = { data: new kind(body), shape };
    p += 46 + nl + b.readUInt16LE(p + 30) + b.readUInt16LE(p + 32);
  }
  return arrays;
}

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

function squeeze(name, info, lods) {
  const a = npz(`${raw}/${name}.npz`);
  const count = a.v.shape[0];
  const lo = [1e9, 1e9, 1e9];
  const hi = [-1e9, -1e9, -1e9];
  const ulo = [1e9, 1e9];
  const uhi = [-1e9, -1e9];
  for (let i = 0; i < count; i++) {
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k], a.v.data[i * 3 + k]);
      hi[k] = Math.max(hi[k], a.v.data[i * 3 + k]);
    }
    for (let k = 0; k < 2; k++) {
      ulo[k] = Math.min(ulo[k], a.uv.data[i * 2 + k]);
      uhi[k] = Math.max(uhi[k], a.uv.data[i * 2 + k]);
    }
  }
  // Whole tiles off the texture coordinates, so the numbers stay small.
  const shift = ulo.map(Math.floor);
  const span = [Math.max(1e-6, uhi[0] - shift[0]), Math.max(1e-6, uhi[1] - shift[1])];
  const size = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) || 1;
  let skin = null;
  try {
    skin = npz(`${raw}/${name}.skin.npz`);
  } catch {}
  const stride = skin ? 32 : 24;
  const bytes = new Uint8Array(count * stride);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < count; i++) {
    const o = i * stride;
    for (let k = 0; k < 3; k++)
      view.setUint16(o + k * 2, Math.round(((a.v.data[i * 3 + k] - lo[k]) / size) * 65535), true);
    for (let k = 0; k < 3; k++)
      view.setInt8(o + 8 + k, Math.round(clamp(a.n.data[i * 3 + k], -1, 1) * 127));
    for (let k = 0; k < 2; k++)
      view.setUint16(
        o + 12 + k * 2,
        Math.round(clamp((a.uv.data[i * 2 + k] - shift[k]) / span[k], 0, 1) * 65535),
        true,
      );
    // Tints are kept as square roots: finer steps in the dark.
    for (let k = 0; k < 3; k++)
      view.setUint8(o + 16 + k, Math.round(Math.sqrt(clamp(a.col.data[i * 3 + k], 0, 1)) * 255));
    view.setUint8(o + 19, Math.round(clamp(a.ao.data[i], 0, 1) * 255));
    view.setUint8(o + 20, a.lay.data[i]);
    view.setUint8(o + 21, a.mx.data[i] > 0.02 ? a.lb.data[i] : a.lay.data[i]);
    view.setUint8(o + 22, Math.round(clamp(a.mx.data[i], 0, 1) * 255));
    if (skin) {
      let left = 255;
      for (let k = 3; k >= 0; k--) {
        const w = k ? Math.round(skin.w.data[i * 4 + k] * 255) : left;
        left -= w;
        view.setUint8(o + 24 + k, w ? skin.j.data[i * 4 + k] : 0);
        view.setUint8(o + 28 + k, w);
      }
    }
  }
  // Weld what became the same.
  const seen = new Map();
  const remap = new Uint32Array(count);
  const keep = [];
  for (let i = 0; i < count; i++) {
    const k = Buffer.from(bytes.buffer, i * stride, stride).toString("latin1");
    let j = seen.get(k);
    if (j === undefined) {
      j = keep.length;
      seen.set(k, j);
      keep.push(i);
    }
    remap[i] = j;
  }
  let index = [];
  const t = a.t.data;
  for (let i = 0; i < t.length; i += 3) {
    const [x, y, z] = [remap[t[i]], remap[t[i + 1]], remap[t[i + 2]]];
    if (x !== y && y !== z && z !== x) index.push(x, y, z);
  }
  index = Uint32Array.from(index);
  const [order, unique] = MeshoptEncoder.reorderMesh(index, true, true);
  const packed = new Uint8Array(unique * stride);
  const pos = new Float32Array(unique * 3);
  const att = new Float32Array(unique * 6);
  keep.forEach((from, i) => {
    const to = order[i];
    if (to === 0xffffffff) return;
    packed.set(bytes.subarray(from * stride, from * stride + stride), to * stride);
    for (let k = 0; k < 3; k++) {
      pos[to * 3 + k] = a.v.data[from * 3 + k];
      att[to * 6 + k] = a.n.data[from * 3 + k];
      att[to * 6 + 3 + k] = a.col.data[from * 3 + k];
    }
  });
  const levels = [index];
  for (const share of lods) {
    const want = Math.max(36, Math.floor((index.length * share) / 3) * 3);
    let [small] = MeshoptSimplifier.simplifyWithAttributes(
      index,
      pos,
      3,
      att,
      6,
      [0.4, 0.4, 0.4, 0.5, 0.5, 0.5],
      null,
      want,
      0.08,
      ["Prune"],
    );
    if (small.length > want * 1.6 && share < 0.3)
      [small] = MeshoptSimplifier.simplifySloppy(index, pos, 3, null, want, 0.2);
    levels.push(small.length ? Uint32Array.from(small) : levels.at(-1));
  }
  // Positions, normals and the rest each in their own stream pack best.
  const streams = [
    [0, 8],
    [8, 4],
    [12, 4],
    [16, 4],
    [20, 4],
    ...(skin
      ? [
          [24, 4],
          [28, 4],
        ]
      : []),
  ];
  const parts = streams.map(([o, n]) => {
    const s = new Uint8Array(unique * n);
    for (let i = 0; i < unique; i++)
      s.set(packed.subarray(i * stride + o, i * stride + o + n), i * n);
    return Buffer.from(MeshoptEncoder.encodeGltfBuffer(s, unique, n, "ATTRIBUTES"));
  });
  const wide = unique > 65535 ? 4 : 2;
  const idx = levels.map((l) => {
    const b =
      wide === 4
        ? new Uint8Array(Uint32Array.from(l).buffer)
        : new Uint8Array(Uint16Array.from(l).buffer);
    return {
      n: l.length,
      b: Buffer.from(MeshoptEncoder.encodeGltfBuffer(b, l.length, wide, "TRIANGLES")),
    };
  });
  const head = {
    name: info.name,
    kind: info.kind,
    ...(info.lod !== undefined ? { lod: info.lod } : {}),
    count: unique,
    wide,
    lo: lo.map((x) => +x.toFixed(5)),
    size: +size.toFixed(6),
    hi: hi.map((x) => +x.toFixed(5)),
    uv: span.map((x) => +x.toFixed(6)),
    v: parts.map((p) => p.length),
    i: idx.map((q) => [q.n, q.b.length]),
  };
  if (skin)
    head.rig = JSON.parse(readFileSync(`${raw}/${name}.rig.json`, "utf8")).map((b) => [
      b.name,
      b.parent,
      ...b.head.map((x) => +x.toFixed(4)),
      ...b.tail.map((x) => +x.toFixed(4)),
    ]);
  return { head, body: Buffer.concat([...parts, ...idx.map((q) => q.b)]) };
}

function write(file, pieces) {
  const head = Buffer.from(JSON.stringify(pieces.map((p) => p.head)));
  const pad = Buffer.alloc((4 - (head.length % 4)) % 4, 32);
  const n = Buffer.alloc(4);
  n.writeUInt32LE(head.length + pad.length);
  const all = Buffer.concat([n, head, pad, ...pieces.map((p) => p.body)]);
  writeFileSync(`${out}/${file}.bin`, all);
  console.log(
    file.padEnd(16),
    (all.length / 1024).toFixed(0).padStart(6),
    "KB ",
    pieces.reduce((s, p) => s + p.head.i[0][0] / 3, 0),
    "triangles",
  );
  return all.length;
}

const names = readdirSync(raw)
  .filter((f) => f.endsWith(".npz") && !f.includes(".skin"))
  .map((f) => f.slice(0, -4));
const group = (file, list) => {
  if (only && !file.startsWith(only)) return;
  if (list.length)
    total += write(
      file,
      list.map(([n, info, lods]) => squeeze(n, info, lods)),
    );
};
const house = names.filter((n) => /\.[012]$/.test(n));
const homes = (list) =>
  list.map((n) => [n, { name: n.slice(0, -2), kind: "house", lod: +n.at(-1) }, []]);
// The town first as seen from a street away, then its near detail.
group("town", [
  ...["streets", "highstreet", "land", "walls"].map((n) => [
    n,
    { name: n, kind: "part" },
    n === "land" ? [0.5] : [0.4, 0.12],
  ]),
  ["hills", { name: "hills", kind: "far" }, []],
  ...names
    .filter((n) => n.startsWith("props"))
    .map((n) => [n, { name: n, kind: "props" }, [0.35, 0.08]]),
  ...homes(house.filter((n) => !n.endsWith(".0"))),
]);
group("near", homes(house.filter((n) => n.endsWith(".0"))));
group(
  "shore",
  ["breakwater", "pier"].map((n) => [n, { name: n, kind: "part" }, [0.4, 0.12]]),
);
group(
  "gutter",
  names
    .filter((n) => n.startsWith("gutter"))
    .map((n) => [n, { name: n, kind: "tiny" }, [0.4, 0.1]]),
);
group("cove", [["cove", { name: "cove", kind: "tiny" }, [0.4, 0.08]]]);
for (const n of names.filter((n) => n.startsWith("room_")))
  group(n, [[n, { name: n, kind: "room" }, [0.42]]]);
for (const n of names.filter((n) => n.startsWith("m_")))
  group(n.slice(2), [[n, { name: n.slice(2), kind: "model" }, [0.35, 0.1]]]);
console.log("total", (total / 1024).toFixed(0), "KB");
