import type { Metadata } from "next";
import { GamePage } from "@/components/game-page";
import { AntakshariGame } from "./antakshari-game";

export const metadata: Metadata = {
  title: "Antakshari",
  description: "Sing a song from the last letter, online with friends and family over voice chat.",
};

export default function AntakshariPage() {
  return (
    <GamePage
      title="Antakshari"
      blurb={
        <>
          Sing a song that starts with your letter. Friends vote, and your song&apos;s last letter
          goes to the next singer.
        </>
      }
    >
      <AntakshariGame />
    </GamePage>
  );
}
