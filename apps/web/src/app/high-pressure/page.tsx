import type { Metadata } from "next";
import { GamePage } from "@/components/game-page";
import { HighPressureLoader } from "./high-pressure-loader";

export const metadata: Metadata = {
  title: "High Pressure",
  description:
    "You're a very small firefighter with a very powerful hose. It puts out fires, and it makes you fly. Save a bakery, a ship full of cats, a skyscraper and a runaway train.",
};

export default function HighPressurePage() {
  return (
    <GamePage
      title="High Pressure"
      blurb="A very small firefighter, a very powerful hose. Where you point it, the fire goes out. The other way is where you go."
    >
      <HighPressureLoader />
    </GamePage>
  );
}
