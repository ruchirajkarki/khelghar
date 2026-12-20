#!/bin/bash
# Cut and pack every Gemini sheet (art-src/gemini/<game>.jpg) into
# apps/web/public/art/<game>/atlas.{webp,json}. The names after each sheet are
# its items in reading order (see pack-sheet.mjs: "-" skips one, "walk*4" makes
# four frames and a "walk" animation). Run from anywhere after pnpm install;
# check a sheet's numbering first with: node apps/web/scripts/art/pack-sheet.mjs <game> art-src/gemini/<game>.jpg --list
set -e
cd "$(dirname "$0")/../../../.."
S=art-src/gemini
P() { g=$1; shift; node apps/web/scripts/art/pack-sheet.mjs $g $S/$g.jpg "$@" | tail -1; }
P akshar tile tile-gold tile-faded star bell
P antakshari mic harmonium madal ring-red ring-gold notes ring-blue ring-green trophy
P baghchal board tiger*4 goat*4 ring*4 dust*4
P carrom board striker black white queen sparkle
P chariot-pull rope wheel chariot puller*5 crowd
P chiya kettle glass biscuits selroti stove table student*4 oldman*4 porter*4 tourist*4
P chungi kid*4 ball dust
P dandi-biyo dandi biyo dulo - batter*4
P draw-guess brush pencil eraser paper easel pot-red pot-yellow pot-blue pot-green pot-orange
P everest climber*4 axe rope oxygen flag prayer-flags ledge crevasse
P holi balloon-red balloon-yellow balloon-blue balloon-green balloon-orange splat-pink splat-yellow splat-blue splat-green splat-orange pichkari kid-throw kid-run kid-soaked
P khukuri-kingdoms --gap 0 villager*4 swordsman*4 archer*4 redcoat*4 house terraces granary market fort rice timber stone salt
P lakhe-chase lakhe*4 kid*4 stall baskets
P langur-burja heart spade diamond club crown flag mat coins cup
P lukamari boy-seek boy-stand boy-run boy-crouch boy-peek girl-seek girl-stand girl-run girl-crouch girl-peek haystack tank door tree basket
P map-pin pin flag mandala mountains pagoda river lake stupa
P mask-dance mask-red mask-white mask-blue mask-yellow madal up down left right
P mokshapat tile-red tile-yellow tile-blue tile-green tile-orange tile-purple snake-s snake-m snake-l ladder-s ladder-m ladder-l pawn-red pawn-blue pawn-green pawn-yellow die
P momo-shop steamer plate achar dough pin coin face-happy face-waiting face-impatient face-angry
P paragliding --gap 0 wing*3 pilot*3 bank*3 bankpilot*3 bird*3 cloud-a cloud-b cloud-c - thermal target boat
P ping swing child*3 kite-a kite-b cloud-a cloud-b cloud-c
P pottery clay wheel*4 pot-a pot-b pot-c pot-d pot-e wheel-top glaze-red glaze-teal glaze-yellow
P quiz right wrong time trophy mountain pagoda flags flower rhino
P rafting raft paddler*5 waves rock-s rocks whirlpool log waves-b
P rmcs folded*4 raja mantri chor sipahi hand*4
P safari --gap 0 jeep*3 jeeptop*3 rhino*3 tiger*3 elephant*3 deer*3 peacock*3 croc*3 grass-s grass-m grass-l - - frame-a frame-b - -
P teahouse-trail lodge-1 lodge-2 lodge-3 bed dalbhat yak sign trekker*4 porter*4
P tihar-lights bowl diyo garland rangoli crow*3 dog*3 cow*3 sparkler*4
P yatra earth plaster slate tiles stone thatch wood terraces
