import type { Metadata } from "next";
import { GamePage } from "@/components/game-page";
import { ScrapheartLoader } from "./scrapheart-loader";

export const metadata: Metadata = {
  title: "Scrapheart",
  description:
    "You're a magnetic heart in a scrapyard. Pull junk to you and it becomes your body: a car door for a shield, a crane hook for a fist. Then fight the others, all the way to the King.",
};

export default function ScrapheartPage() {
  return (
    <GamePage
      title="Scrapheart"
      blurb="You're a magnetic heart in a scrapyard. Pull in junk and it becomes your body. Then fight the others for theirs."
    >
      <ScrapheartLoader />
    </GamePage>
  );
}
