import type { Metadata } from "next";
import { GamePage } from "@/components/game-page";
import { MomoShopGame } from "./momo-game";

export const metadata: Metadata = {
  title: "Momo Shop Rush",
  description:
    "Run a busy momo shop alone or with up to 3 friends: fold, steam, fry and serve before the customers walk out.",
};

export default function MomoShopPage() {
  return (
    <GamePage
      title="Momo Shop Rush"
      blurb="Fold, steam, fry and serve momo before the customers lose patience. Alone, or with up to 3 friends."
    >
      <MomoShopGame />
    </GamePage>
  );
}
