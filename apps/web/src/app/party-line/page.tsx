import type { Metadata } from "next";
import { GamePage } from "@/components/game-page";
import { PartyLineLoader } from "./party-line-loader";

export const metadata: Metadata = {
  title: "Party Line",
  description:
    "Run the only telephone switchboard in a snowed-in mountain town for seven nights. Plug in the calls, and decide whether to listen.",
};

export default function PartyLinePage() {
  return (
    <GamePage
      title="Party Line"
      blurb="Seven nights at the only switchboard in a small mountain town. Everything anyone says goes through your hands."
    >
      <PartyLineLoader />
    </GamePage>
  );
}
