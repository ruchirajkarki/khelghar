import type { Metadata } from "next";
import { GamePage } from "@/components/game-page";
import { EcholightLoader } from "./echolight-loader";

export const metadata: Metadata = {
  title: "Echolight",
  description:
    "You are a small blind bat in a pitch-dark cave, and you see only what your voice touches. Call, remember, and bring the lost pups home past things that hunt by ear.",
};

export default function EcholightPage() {
  return (
    <GamePage
      title="Echolight"
      blurb="You are a small blind bat. You see only what your voice touches, and whatever your light touches can hear you."
    >
      <EcholightLoader />
    </GamePage>
  );
}
