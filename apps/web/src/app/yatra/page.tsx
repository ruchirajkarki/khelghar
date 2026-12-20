import type { Metadata } from "next";
import { GamePage } from "@/components/game-page";
import { YatraLoader } from "./yatra-loader";

export const metadata: Metadata = {
  title: "Yatra",
  description:
    "A low-poly 3D village adventure: make a home in a Bandipur-style hill village, gather, build and get to know your neighbours.",
};

export default function YatraPage() {
  return (
    <GamePage
      title="Yatra"
      native="यात्रा"
      blurb="Make a home in a hill village. Gather, build up your little mud hut and get to know the neighbours, who remember you."
    >
      <YatraLoader />
    </GamePage>
  );
}
