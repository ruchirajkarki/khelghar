import type { Metadata } from "next";
import { GamePage } from "@/components/game-page";
import { ChiyaGame } from "./chiya-game";

export const metadata: Metadata = {
  title: "Chiya Pasal",
  description:
    "Grow one roadside tea stall into a café. Serve chiya to students, drivers and office folks.",
};

export default function ChiyaPage() {
  return (
    <GamePage
      title="Chiya Pasal"
      native="चिया पसल"
      blurb={
        <>
          Start with one kettle on a roadside cart. Pour chiya for students, drivers and office
          folks, add stoves, samosa and sel roti, and grow into a café. Your stoves keep brewing
          while you&apos;re away.
        </>
      }
      width="3xl"
      after={
        <p className="mt-6 text-center text-xs text-muted">
          Rupees here are play money only. They can&apos;t be bought or cashed out.
        </p>
      }
    >
      <ChiyaGame />
    </GamePage>
  );
}
