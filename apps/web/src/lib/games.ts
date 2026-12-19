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

/** The game catalogue shown on the home page. Add new games here. */
export const GAMES: GameInfo[] = [
  {
    slug: "baghchal",
    name: "Baghchal",
    tagline: "Tigers and goats, the classic board game from Nepal.",
    status: "playable",
    players: "2 players on one screen",
    emoji: "🐯",
    tags: ["board", "friends"],
  },
  {
    slug: "rmcs",
    name: "Raja Mantri Chor Sipahi",
    tagline: "The chits game from school. Find the Chor, or bluff your way out.",
    status: "playable",
    players: "4 players online, bots fill empty seats",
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
    slug: "mask-dance",
    name: "Mask Dance",
    tagline: "Tap in time to the dhime drums and cymbals so your masked dancer spins and leaps for the Indra Jatra crowd.",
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
    slug: "more",
    name: "More games",
    tagline: "New mini games are on the way.",
    status: "coming-soon",
    players: "Soon",
    emoji: "🎲",
  },
];
