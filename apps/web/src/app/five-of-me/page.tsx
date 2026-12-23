import type { Metadata } from "next";
import { GamePage } from "@/components/game-page";
import { FiveOfMeLoader } from "./five-of-me-loader";

export const metadata: Metadata = {
  title: "Five of Me",
  description:
    "A co-op puzzle for one. Your last run plays again beside you, solid and ticking, until five of you work together to start a stopped clock tower.",
};

export default function FiveOfMePage() {
  return (
    <GamePage
      title="Five of Me"
      native="पाँच म"
      blurb="A co-op game where every teammate is you, a minute ago. Start the stopped clock, one room at a time."
    >
      <FiveOfMeLoader />
    </GamePage>
  );
}
