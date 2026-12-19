/**
 * Every online game's room, by name. To add a game: put its room in
 * rooms/<game>/ and add one line here. The browser joins with the same name.
 */
import { defineRoom } from "@colyseus/core";
import { ROOM_NAME as RMCS } from "@khelghar/rmcs";
import { RmcsRoom } from "./rmcs/room";
import { ROOM_NAME as LANGUR_BURJA } from "@khelghar/langur-burja";
import { LangurBurjaRoom } from "./langur-burja/room";
import { ROOM_NAME as DRAW_GUESS } from "@khelghar/draw-guess";
import { DrawGuessRoom } from "./draw-guess/room";
import { ROOM_NAME as QUIZ } from "@khelghar/quiz";
import { QuizRoom } from "./quiz/room";
import { ROOM_NAME as EVEREST } from "@khelghar/everest";
import { EverestRoom } from "./everest/room";
import { ROOM_NAME as MASK_DANCE } from "@khelghar/mask-dance";
import { MaskDanceRoom } from "./mask-dance/room";
import { ROOM_NAME as PING } from "@khelghar/ping";
import { PingRoom } from "./ping/room";
import { ROOM_NAME as LUKAMARI } from "@khelghar/lukamari";
import { LukamariRoom } from "./lukamari/room";

export const rooms = {
  [RMCS]: defineRoom(RmcsRoom),
  [LANGUR_BURJA]: defineRoom(LangurBurjaRoom),
  [DRAW_GUESS]: defineRoom(DrawGuessRoom),
  [QUIZ]: defineRoom(QuizRoom),
  [EVEREST]: defineRoom(EverestRoom),
  [MASK_DANCE]: defineRoom(MaskDanceRoom),
  [PING]: defineRoom(PingRoom),
  [LUKAMARI]: defineRoom(LukamariRoom),
};
