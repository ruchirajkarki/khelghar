/// <reference lib="webworker" />
/** Paints ground chunks off the main thread; see `terrain-bake.ts`. */
import {
  type BakeReply,
  type BakeRequest,
  bakeChunk,
  bakeOverview,
  type Feature,
} from "./terrain-bake";

const scope = self as unknown as DedicatedWorkerGlobalScope;
let features: Feature[] = [];

function reply(msg: BakeReply): void {
  scope.postMessage(msg, [msg.image]);
}

scope.onmessage = (ev: MessageEvent<BakeRequest>) => {
  const msg = ev.data;
  if (msg.type === "init") {
    features = msg.features;
  } else if (msg.type === "overview") {
    const canvas = bakeOverview(features) as OffscreenCanvas;
    reply({ type: "overview", image: canvas.transferToImageBitmap() });
  } else {
    const { cx, cy } = msg;
    const { canvas, deco } = bakeChunk(cx, cy, features);
    const image = (canvas as OffscreenCanvas).transferToImageBitmap();
    reply({ type: "chunk", cx, cy, image, deco });
  }
};
