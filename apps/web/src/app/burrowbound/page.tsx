import type { Metadata } from "next";
import { GamePage } from "@/components/game-page";
import { BurrowboundLoader } from "./burrowbound-loader";

export const metadata: Metadata = {
  title: "Knockdeep",
  description:
    "Drive a drilling machine through a small planet, in any direction. Follow the knocking, dig out your crew, and mind what you let into the tunnel behind you.",
};

export default function BurrowboundPage() {
  return (
    <GamePage
      title="Knockdeep"
      blurb="Your crew is stuck inside a small planet, knocking. Dig to them any way you like: every tunnel is real, and so is the water that follows you down it."
    >
      <BurrowboundLoader />
    </GamePage>
  );
}
