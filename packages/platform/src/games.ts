/** Categories people can browse by on the home page. */
export const CATEGORIES = [
  { id: "solo", label: "Play solo" },
  { id: "friends", label: "With friends" },
  { id: "board", label: "Board games" },
  { id: "party", label: "Cards & party" },
  { id: "puzzle", label: "Puzzles" },
  { id: "daily", label: "Daily" },
  { id: "rhythm", label: "Rhythm" },
  { id: "coop", label: "Co-op" },
  { id: "quiz", label: "Quiz & trivia" },
  { id: "arcade", label: "Skill & arcade" },
  { id: "tycoon", label: "Tycoon" },
  { id: "strategy", label: "Strategy" },
  { id: "casual", label: "Calm & casual" },
] as const;

export type GameTag = (typeof CATEGORIES)[number]["id"];

export type GameInfo = {
  slug: string;
  name: string;
  tagline: string;
  status: "playable" | "coming-soon";
  players: string;
  emoji: string;
  /**
   * Categories this game shows up under. Add "solo" if it can be played
   * alone (against bots or as a solo game). See AGENTS.md.
   */
  tags?: GameTag[];
};

export const playsSolo = (g: GameInfo) => g.tags?.includes("solo") ?? false;

/**
 * The game's home page thumbnail (320 x 240, transparent, shown at half size).
 * Made from its sprite atlas by apps/web/scripts/art/thumbs.mjs; a new game
 * gets a line in PICKS there.
 */
export const gameThumb = (g: Pick<GameInfo, "slug">) => `/art/${g.slug}/thumb.webp`;

/** The game catalogue shown on the home page. Add new games here. */
export const GAMES: GameInfo[] = [
  {
    slug: "baghchal",
    name: "Baghchal",
    tagline: "Tigers and goats, the classic board game from Nepal.",
    status: "playable",
    players: "Solo vs the computer, with a friend, or quick play",
    emoji: "🐯",
    tags: ["board", "friends", "solo"],
  },
  {
    slug: "rmcs",
    name: "Raja Mantri Chor Sipahi",
    tagline: "The chits game from school. Find the Chor, or bluff your way out.",
    status: "playable",
    players: "Solo with bots, with friends, or quick play",
    emoji: "👑",
    tags: ["party", "friends", "solo"],
  },
  {
    slug: "langur-burja",
    name: "Langur Burja",
    tagline: "The Dashain dice game. Bet play points on crown, flag, heart and more.",
    status: "playable",
    players: "Online with friends or against bots",
    emoji: "🎲",
    tags: ["party", "friends", "solo"],
  },
  {
    slug: "akshar",
    name: "Akshar",
    tagline: "The daily Nepali word puzzle. One word a day, six tries.",
    status: "playable",
    players: "1 player, a new word every day",
    emoji: "🔤",
    tags: ["puzzle", "daily", "solo"],
  },
  {
    slug: "quiz",
    name: "Nepal Quiz Battle",
    tagline: "Ten quick questions about Nepal, from momo to mountains, plus guess the language.",
    status: "playable",
    players: "2 to 8 players online",
    emoji: "❓",
    tags: ["party", "friends"],
  },
  {
    slug: "party-line",
    name: "Party Line",
    tagline:
      "Run the only switchboard in a snowed-in mountain town. Plug in the calls, and decide whether to listen.",
    status: "playable",
    players: "1 player, seven nights, six endings",
    emoji: "☎️",
    tags: ["solo", "casual"],
  },
  {
    slug: "mask-dance",
    name: "Mask Dance",
    tagline:
      "Tap in time to the dhime drums and cymbals so your masked dancer spins and leaps for the Indra Jatra crowd.",
    status: "playable",
    players: "Solo, or a dance-off with a friend",
    emoji: "🥁",
    tags: ["rhythm", "friends", "solo"],
  },
  {
    slug: "ping",
    name: "Dashain Ping",
    tagline: "Swing the bamboo ping to the beat. Highest swing in 30 seconds wins.",
    status: "playable",
    players: "Solo, or race up to 8 friends online",
    emoji: "🎋",
    tags: ["solo", "friends", "rhythm"],
  },
  {
    slug: "draw-guess",
    name: "Draw and guess",
    tagline: "Momo, Dharahara, load shedding: one friend draws, everyone else races to guess.",
    status: "playable",
    players: "3 to 8 players online",
    emoji: "✏️",
    tags: ["party", "friends"],
  },
  {
    slug: "everest",
    name: "Everest Climb",
    tagline:
      "Lead a team up the South Col route. Share the oxygen, fix the ropes, beat the weather.",
    status: "playable",
    players: "Co-op: solo with bot climbers, or 2 to 4 online",
    emoji: "🏔️",
    tags: ["coop", "friends", "solo"],
  },
  {
    slug: "five-of-me",
    name: "Five of Me",
    tagline:
      "A co-op game where every teammate is you, a minute ago. Five of you, one stopped clock tower.",
    status: "playable",
    players: "1 player, twenty rooms",
    emoji: "🕰️",
    tags: ["solo", "puzzle"],
  },
  {
    slug: "tihar-lights",
    name: "Tihar Lights",
    tagline: "A calm logic puzzle. String lights between the houses until every diyo glows.",
    status: "playable",
    players: "Solo, a new puzzle every day",
    emoji: "🪔",
    tags: ["puzzle", "daily", "solo"],
  },
  {
    slug: "foldlands",
    name: "Foldlands",
    tagline: "The map is paper. Fold it until two far-off roads meet, and carry the letter across.",
    status: "playable",
    players: "Solo: 24 story maps and a new one every day",
    emoji: "🗺️",
    tags: ["puzzle", "daily", "solo"],
  },
  {
    slug: "lukamari",
    name: "Lukamari",
    tagline:
      "Hide and seek in an old Newari courtyard. Be a pot, a pigeon or a sleeping dog, and stay still.",
    status: "playable",
    players: "Online with friends or against bots, 4 players",
    emoji: "🫣",
    tags: ["party", "friends", "solo"],
  },
  {
    slug: "momo-shop",
    name: "Momo Shop Rush",
    tagline: "Fold, steam, fry and serve momo before the customers walk out.",
    status: "playable",
    players: "Solo, or 2 to 4 cooks online",
    emoji: "🥟",
    tags: ["coop", "friends", "solo"],
  },
  {
    slug: "high-pressure",
    name: "High Pressure",
    tagline:
      "A very small firefighter, a very powerful hose. It puts out fires, and it makes you fly.",
    status: "playable",
    players: "Solo, a new alarm every night",
    emoji: "🚒",
    tags: ["solo", "arcade"],
  },
  {
    slug: "chungi",
    name: "Chungi",
    tagline:
      "Keep the rubber-band ball in the air. Kick, knee, heel kick, and it only gets faster.",
    status: "playable",
    players: "Solo for high scores, or friends take turns",
    emoji: "🦶",
    tags: ["arcade", "solo", "friends"],
  },
  {
    slug: "skyherd",
    name: "Skyherd",
    tagline:
      "Ride a great bird and herd clouds like sheep. Drive them over a dry valley and bring the rain.",
    status: "playable",
    players: "Solo, nine flights, and a new sky every day",
    emoji: "☁️",
    tags: ["solo", "arcade"],
  },
  {
    slug: "rafting",
    name: "Trishuli Rafting",
    tagline:
      "Share a raft down the Trishuli. Paddle together through rapids, rocks and whirlpools.",
    status: "playable",
    players: "1 to 4 paddlers, bots take empty seats",
    emoji: "🛶",
    tags: ["coop", "friends", "solo"],
  },
  {
    slug: "loopwright",
    name: "Half a Coaster",
    tagline:
      "You're in the front car and the track ends just ahead. Draw hills, loops and jumps before the wheels get there.",
    status: "playable",
    players: "1 player, with a new ride every day",
    emoji: "🎢",
    tags: ["solo", "arcade"],
  },
  {
    slug: "mokshapat",
    name: "Mokshapat",
    tagline: "Snakes and ladders as it began: kindness lifts you up, anger pulls you down.",
    status: "playable",
    players: "2 to 4: with bots, quick play, or friends by code",
    emoji: "🐍",
    tags: ["board", "friends", "solo"],
  },
  {
    slug: "big-little",
    name: "Big Little",
    tagline:
      "Be as small as a beetle or as big as a house, whenever you like, and get a harbour town's stolen treasures back.",
    status: "playable",
    players: "1 player, with a new parcel round every day",
    emoji: "🥾",
    tags: ["solo", "arcade", "daily"],
  },
  {
    slug: "ludo",
    name: "Ludo",
    tagline:
      "Race your tokens home and send rivals back to their yard, by your own house rules: partners, blocks, capture to go home.",
    status: "playable",
    players: "2 to 4: with bots, quick play, or friends by code",
    emoji: "🎲",
    tags: ["board", "friends", "solo"],
  },
  {
    slug: "pottery",
    name: "Mato",
    tagline:
      "A calm pottery wheel in Bhaktapur. Shape the clay to each order, fire it under straw and paint it.",
    status: "playable",
    players: "1 player, with a new daily order",
    emoji: "🏺",
    tags: ["solo", "daily", "puzzle"],
  },
  {
    slug: "burrowbound",
    name: "Knockdeep",
    tagline:
      "Drive a drilling machine through a small planet, any way you like. Dig out your crew, and mind what you let in behind you.",
    status: "playable",
    players: "1 player, with a new planet every day",
    emoji: "⛏️",
    tags: ["solo", "arcade", "daily"],
  },
  {
    slug: "chiya",
    name: "Chiya Pasal",
    tagline: "Grow a roadside tea stall into a café. Your stoves keep brewing while you're away.",
    status: "playable",
    players: "1 player, at your own pace",
    emoji: "🍵",
    tags: ["solo", "tycoon"],
  },
  {
    slug: "dandi-biyo",
    name: "Dandi Biyo",
    tagline:
      "The village stick-and-peg game. Flick the biyo, whack it in the air, dodge the catch.",
    status: "playable",
    players: "Alone for distance, or 2 to 4 with friends or bots",
    emoji: "🏏",
    tags: ["arcade", "solo", "friends"],
  },
  {
    slug: "sandhook",
    name: "Sandhook",
    tagline:
      "Hook a beast the size of a ship, ride the dunes behind it on a board, climb aboard and pull the old iron out.",
    status: "playable",
    players: "Solo, a new beast to ride every day",
    emoji: "🪝",
    tags: ["solo", "arcade"],
  },
  {
    slug: "holi",
    name: "Holi Colour Battle",
    tagline: "Two teams, one Kathmandu square, three minutes. Splash colour and cover the ground.",
    status: "playable",
    players: "2 vs 2 up to 4 vs 4, online or with bots",
    emoji: "🎨",
    tags: ["party", "friends", "solo"],
  },
  {
    slug: "tub-war",
    name: "Tin Tide",
    tagline:
      "A sea battle in a bathtub. Push real waves with your hand and swamp the clockwork pirates.",
    status: "playable",
    players: "Solo, with a new battle every day",
    emoji: "🛁",
    tags: ["solo", "strategy", "daily"],
  },
  {
    slug: "teahouse-trail",
    name: "Teahouse Trail",
    tagline:
      "Grow one little teahouse into a chain of trekking lodges, up to the glacier. Mind the porters and the monsoon.",
    status: "playable",
    players: "1 player, saves your progress",
    emoji: "🏔️",
    tags: ["tycoon", "solo"],
  },
  {
    slug: "wobblekin",
    name: "Wobblekin",
    tagline:
      "Breed soft little creatures that have never walked before, and watch each generation learn to cross dunes, streams and gaps.",
    status: "playable",
    players: "1 player, with a new island every day",
    emoji: "🐾",
    tags: ["solo", "casual"],
  },
  {
    slug: "carrom",
    name: "Carrom",
    tagline: "Flick the striker, pot your coins, chase the queen. Rules you can change.",
    status: "playable",
    players: "2 or 4: online with friends or against bots",
    emoji: "🎯",
    tags: ["board", "friends", "solo"],
  },
  {
    slug: "antakshari",
    name: "Antakshari",
    tagline:
      "Sing a song from the last letter. Friends vote, ten seconds to start, or you lose a life.",
    status: "playable",
    players: "2 to 8 friends online, over voice chat",
    emoji: "🎤",
    tags: ["party", "friends"],
  },
  {
    slug: "paragliding",
    name: "Pokhara Paragliding",
    tagline:
      "Launch from Sarangkot, ride thermals, dodge birds and clouds, land on the target by Phewa Lake.",
    status: "playable",
    players: "Solo (today's sky), with friends, or quick play; bots optional",
    emoji: "🪂",
    tags: ["arcade", "solo", "friends", "daily"],
  },
  {
    slug: "echolight",
    name: "Echolight",
    tagline:
      "A blind bat sees only what its voice touches. Find the lost pups, and don't wake what listens.",
    status: "playable",
    players: "Solo: ten caves, and a new one every night",
    emoji: "🦇",
    tags: ["solo", "arcade"],
  },
  {
    slug: "map-pin",
    name: "Drop the Pin: Nepal",
    tagline:
      "A district, peak, lake or temple: tap where it is on a blank map of Nepal. Closest pin wins.",
    status: "playable",
    players: "Solo daily and practice, quick play, or 2 to 8 friends online",
    emoji: "📍",
    tags: ["quiz", "daily", "solo", "friends"],
  },
  {
    slug: "lakhe-chase",
    name: "Lakhe chase",
    tagline:
      "Festival tag in old Newari streets. Dodge the masked Lakhe, grab sweets, and be the last kid standing.",
    status: "playable",
    players: "3 to 8: with bots, quick play, or friends by code",
    emoji: "👹",
    tags: ["arcade", "party", "friends", "solo"],
  },
  {
    slug: "swingback",
    name: "Swingback",
    tagline:
      "Swing hand over hand through a forest on a walking giant's back. Let go as it steps and fly twice as far.",
    status: "playable",
    players: "Solo, with a new crossing every day",
    emoji: "🐒",
    tags: ["solo", "arcade"],
  },
  {
    slug: "chariot-pull",
    name: "Chariot Pull",
    tagline:
      "Pull the tall festival chariot through Patan's lanes as one team. Pull on the beat, steer the corners, hold under the wires.",
    status: "playable",
    players: "Co-op: solo with bot pullers, or 2 to 8 online",
    emoji: "🛕",
    tags: ["coop", "rhythm", "friends", "solo"],
  },
  {
    slug: "safari",
    name: "Chitwan Safari",
    tagline:
      "Ride a jeep through Chitwan and photograph rhinos, gharials, peacocks and, if you're lucky, a tiger.",
    status: "playable",
    players: "Solo with a daily safari, or compare albums with friends",
    emoji: "🦏",
    tags: ["solo", "friends", "daily", "casual"],
  },
  {
    slug: "slipaway",
    name: "Slipaway",
    tagline:
      "You're an octopus, breaking out of the aquarium. Pour through gaps, cross the ceiling, and be a very good coral when the torch comes round.",
    status: "playable",
    players: "1 player: one night, eight rooms, and an errand every day",
    emoji: "🐙",
    tags: ["solo", "daily", "casual"],
  },
  {
    slug: "yatra",
    name: "Yatra",
    tagline:
      "A 3D hill village like Bandipur: gather, grow your mud hut into a proud home, and get to know neighbours who remember you.",
    status: "playable",
    players: "1 player (first region: Bandipur)",
    emoji: "🏡",
    tags: ["solo"],
  },
  {
    slug: "khukuri-kingdoms",
    name: "Khukuri Kingdoms",
    tagline:
      "A hill-fort strategy game. Grow a hill village, gather rice, timber, stone and salt, and hold the ridge against the Company.",
    status: "playable",
    players: "Solo: a mission, or a skirmish against the computer",
    emoji: "🏯",
    tags: ["strategy", "solo"],
  },
  {
    slug: "legion-claim",
    name: "Legion Claim",
    tagline:
      "Start as one Level 1 fighter in a living open arena. Defeat enemies to claim them, slay rival commanders to swallow their armies, and merge up to Level 30.",
    status: "playable",
    players: "Solo vs 6 to 10 AI rival commanders",
    emoji: "⚔️",
    tags: ["solo", "arcade", "strategy"],
  },
  {
    slug: "nova-shift",
    name: "Nova Shift",
    tagline:
      "One room, four ways to be in it. Fold down to a line or unfold into 4D, and the same place has a different way out.",
    status: "playable",
    players: "1 player, 18 rooms so far",
    emoji: "✴️",
    tags: ["solo", "puzzle"],
  },
  {
    slug: "scrapheart",
    name: "Scrapheart",
    tagline:
      "You're a magnetic heart in a scrapyard. Pull in junk and it becomes your body: a car door for a shield, a crane hook for a fist. Then fight the others for theirs.",
    status: "playable",
    players: "1 player, with a new challenge every day",
    emoji: "🧲",
    tags: ["solo", "arcade"],
  },
  {
    slug: "first-contact",
    name: "First Contact",
    tagline:
      "A visitor docks, speaking a language nobody knows. Watch what it does, work out its eight words, then answer it.",
    status: "playable",
    players: "Solo, a new language every day",
    emoji: "🛸",
    tags: ["puzzle", "daily", "solo"],
  },
  {
    slug: "more",
    name: "More games",
    tagline: "New mini games are on the way.",
    status: "coming-soon",
    players: "Soon",
    emoji: "🎲",
  },
];

const PLAYABLE = new Set(GAMES.filter((g) => g.status === "playable").map((g) => g.slug));
export const isPlayable = (slug: string) => PLAYABLE.has(slug);

/**
 * Games with no table that ends: they count a play when it starts, or once per
 * visit. Every other game counts when it finishes. See docs/admin.md.
 */
export const COUNTED_AT_START: ReadonlySet<string> = new Set([
  "akshar",
  "burrowbound",
  "big-little",
  "chiya",
  "chungi",
  "echolight",
  "first-contact",
  "foldlands",
  "five-of-me",
  "high-pressure",
  "khukuri-kingdoms",
  "legion-claim",
  "loopwright",
  "nova-shift",
  "party-line",
  "pottery",
  "skyherd",
  "swingback",
  "slipaway",
  "sandhook",
  "scrapheart",
  "teahouse-trail",
  "tihar-lights",
  "tub-war",
  "wobblekin",
  "yatra",
]);
