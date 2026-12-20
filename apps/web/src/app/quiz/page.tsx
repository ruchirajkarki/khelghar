import type { Metadata } from "next";
import { GamePage } from "@/components/game-page";
import { QuizGame } from "./quiz-game";

export const metadata: Metadata = {
  title: "Nepal Quiz Battle",
  description:
    "Ten quick questions about Nepal. Play with 2 to 8 friends: faster right answers score more.",
};

export default function QuizPage() {
  return (
    <GamePage
      title="Nepal Quiz Battle"
      blurb="Ten quick questions about Nepal, played with 2 to 8 friends. Faster right answers score more."
    >
      <QuizGame />
    </GamePage>
  );
}
