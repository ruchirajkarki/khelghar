/**
 * Every online game's room, by name. To add a game: put its room in
 * rooms/<game>/ and add one line here. The browser joins with the same name.
 * Rooms that use the shared lobby (solo / private / quick play) register with
 * lobbyRoom() instead of defineRoom(), so quick play only matches quick-play
 * rooms. See "Plugging a game into the lobby" in AGENTS.md.
 * guardRooms() checks seat tickets and game access (beta groups, switched
 * off) for every room; see access.ts.
 */
import { defineRoom } from "@colyseus/core";
import { ROOM_NAME as ANTAKSHARI } from "@khelghar/antakshari";
import { ROOM_NAME as BAGHCHAL } from "@khelghar/baghchal";
import { ROOM_NAME as CARROM } from "@khelghar/carrom";
import { ROOM_NAME as CHARIOT_PULL } from "@khelghar/chariot-pull";
import { ROOM_NAME as DANDI_BIYO } from "@khelghar/dandi-biyo";
import { ROOM_NAME as DRAW_GUESS } from "@khelghar/draw-guess";
import { ROOM_NAME as EVEREST } from "@khelghar/everest";
import { ROOM_NAME as HOLI } from "@khelghar/holi";
import { ROOM_NAME as LAKHE_CHASE } from "@khelghar/lakhe-chase";
import { ROOM_NAME as LANGUR_BURJA } from "@khelghar/langur-burja";
import { ROOM_NAME as LUDO } from "@khelghar/ludo";
import { ROOM_NAME as LUKAMARI } from "@khelghar/lukamari";
import { ROOM_NAME as MAP_PIN } from "@khelghar/map-pin";
import { ROOM_NAME as MASK_DANCE } from "@khelghar/mask-dance";
import { ROOM_NAME as MOKSHAPAT } from "@khelghar/mokshapat";
import { ROOM_NAME as MOMO_SHOP } from "@khelghar/momo-shop";
import { ROOM_NAME as PARAGLIDING } from "@khelghar/paragliding";
import { ROOM_NAME as PING } from "@khelghar/ping";
import { ROOM_NAME as QUIZ } from "@khelghar/quiz";
import { ROOM_NAME as RAFTING } from "@khelghar/rafting";
import { ROOM_NAME as RMCS } from "@khelghar/rmcs";
import { ROOM_NAME as SAFARI } from "@khelghar/safari";
import { guardRooms } from "../access";
import { lobbyRoom } from "../lobby";
import { AntakshariRoom } from "./antakshari/room";
import { BaghchalRoom } from "./baghchal/room";
import { CarromRoom } from "./carrom/room";
import { ChariotPullRoom } from "./chariot-pull/room";
import { DandiBiyoRoom } from "./dandi-biyo/room";
import { DrawGuessRoom } from "./draw-guess/room";
import { EverestRoom } from "./everest/room";
import { HoliRoom } from "./holi/room";
import { LakheChaseRoom } from "./lakhe-chase/room";
import { LangurBurjaRoom } from "./langur-burja/room";
import { LudoRoom } from "./ludo/room";
import { LukamariRoom } from "./lukamari/room";
import { MapPinRoom } from "./map-pin/room";
import { MaskDanceRoom } from "./mask-dance/room";
import { MokshapatRoom } from "./mokshapat/room";
import { MomoShopRoom } from "./momo-shop/room";
import { ParaglidingRoom } from "./paragliding/room";
import { PingRoom } from "./ping/room";
import { QuizRoom } from "./quiz/room";
import { RaftingRoom } from "./rafting/room";
import { RmcsRoom } from "./rmcs/room";
import { SafariRoom } from "./safari/room";

export const rooms = guardRooms({
  [BAGHCHAL]: lobbyRoom(BaghchalRoom),
  [RMCS]: lobbyRoom(RmcsRoom),
  [LANGUR_BURJA]: defineRoom(LangurBurjaRoom),
  [DRAW_GUESS]: defineRoom(DrawGuessRoom),
  [QUIZ]: defineRoom(QuizRoom),
  [EVEREST]: defineRoom(EverestRoom),
  [MASK_DANCE]: defineRoom(MaskDanceRoom),
  [PING]: defineRoom(PingRoom),
  [LUKAMARI]: lobbyRoom(LukamariRoom),
  [MOMO_SHOP]: defineRoom(MomoShopRoom),
  [CHARIOT_PULL]: lobbyRoom(ChariotPullRoom),
  [SAFARI]: lobbyRoom(SafariRoom),
  [RAFTING]: lobbyRoom(RaftingRoom),
  [MOKSHAPAT]: lobbyRoom(MokshapatRoom),
  [DANDI_BIYO]: lobbyRoom(DandiBiyoRoom),
  [HOLI]: lobbyRoom(HoliRoom),
  [ANTAKSHARI]: defineRoom(AntakshariRoom),
  [PARAGLIDING]: lobbyRoom(ParaglidingRoom),
  [CARROM]: lobbyRoom(CarromRoom),
  [MAP_PIN]: lobbyRoom(MapPinRoom),
  [LAKHE_CHASE]: lobbyRoom(LakheChaseRoom),
  [LUDO]: lobbyRoom(LudoRoom),
});
