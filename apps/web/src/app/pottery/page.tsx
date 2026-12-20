import type { Metadata } from "next";
import { GamePage } from "@/components/game-page";
import { PotteryGame } from "./pottery-game";

export const metadata: Metadata = {
  title: "Mato",
  description:
    "A calm pottery wheel game set in Bhaktapur's pottery square: shape the clay, fire it under straw, paint it.",
};

export default function PotteryPage() {
  return (
    <GamePage
      title="Mato"
      native="माटो"
      blurb={
        <>
          A potter&apos;s wheel in Bhaktapur&apos;s pottery square. Shape the clay to each
          customer&apos;s order, fire it under straw and paint it.
        </>
      }
    >
      <PotteryGame />
    </GamePage>
  );
}
