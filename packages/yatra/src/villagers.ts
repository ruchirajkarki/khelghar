/**
 * The people of the village. Each one remembers you: whether you've met,
 * when you last spoke, how well you know each other, whether you helped
 * them, and what your house looked like the last time they saw it.
 * People and lines are made up for the game.
 */
import type { HomeLevels } from "./home";
import { homeScore } from "./home";
import { hash } from "./math";
import type { Cost } from "./types";

export interface VillagerDef {
  id: string;
  name: string;
  np: string;
  role: string;
  /** Picks clothes and build in the view. */
  look: { cloth: number; scarf: number; height: number; child?: boolean; elder?: boolean };
  intro: string[];
  chat: string[];
  request: {
    want: Cost;
    ask: string;
    /** Said when you come back without the things. */
    reminder: string;
    thanks: string;
    /** What helping them gives you, shown in the journal. */
    reward: string;
  };
  /** Once you're friends, the first visit of the day may come with this. */
  gift?: { items: Cost; line: string };
  /** Their own words about your house reaching a level (else the general lines). */
  houseLines?: Partial<Record<number, string>>;
}

export const VILLAGERS: Record<string, VillagerDef> = {
  maya: {
    id: "maya",
    name: "Maya Didi",
    np: "माया दिदी",
    role: "runs the teahouse",
    look: { cloth: 0, scarf: 1, height: 1 },
    intro: [
      "Namaste! Welcome to the bazaar. I'm Maya, this is my teahouse.",
      "You're the new one with the little mud house below the street? Come by for chiya any time.",
    ],
    chat: [
      "The morning mist sits in the valley like milk in a bowl. Best time for chiya.",
      "Travellers ask me where the road goes. I tell them: up, and then a little more up.",
      "My grandmother poured tea on this same street, back when mule trains came through.",
      "When the terraces turn gold, the whole bazaar smells of rice straw and woodsmoke.",
    ],
    request: {
      want: { wood: 4 },
      ask: "My stove is nearly out. Could you bring me 4 wood? Fallen branches lie under the trees down the slopes.",
      reminder: "Still waiting on that wood for my stove, no hurry. 4 pieces will do.",
      thanks:
        "Dry wood, wonderful! Sit, the first cup is on me. And the carrom board by the door is free whenever you like.",
      reward: "Maya Didi shares extra straw from the traders with friends.",
    },
    gift: { items: { straw: 2 }, line: "A trader left extra straw. Take some for your roof." },
  },
  bishnu: {
    id: "bishnu",
    name: "Bishnu Dai",
    np: "विष्णु दाइ",
    role: "mason",
    look: { cloth: 1, scarf: 0, height: 1.06 },
    intro: [
      "Careful, these flagstones are older than both of us.",
      "I'm Bishnu. I lay stone. If you want a house that stands for a hundred years, you'll want my help.",
    ],
    chat: [
      "A good wall leans into the hill, not away from it.",
      "The terraces are walls too. Every one of them was built by hand.",
      "Rain finds every crack. Build for the monsoon, not for the sunny days.",
    ],
    request: {
      want: { stone: 5 },
      ask: "Bring me 5 slate stones from the rocks on the hillside and I'll teach you to build with stone.",
      reminder: "5 slate stones, and we start your lessons.",
      thanks:
        "Good flat slate. Watch: wide stones at the bottom, small ones to fill the gaps. Now you can build a stone house.",
      reward: "Bishnu Dai taught you stonework: you can build a stone house.",
    },
    gift: {
      items: { stone: 2 },
      line: "These were left over from the wall I fixed. They're yours.",
    },
    houseLines: {
      3: "You built that stone house yourself? The walls are straight. I'm impressed.",
    },
  },
  ramesh: {
    id: "ramesh",
    name: "Ramesh Kaka",
    np: "रमेश काका",
    role: "carpenter",
    look: { cloth: 2, scarf: 2, height: 0.98, elder: true },
    intro: [
      "Mind the shavings. I'm Ramesh, the carpenter.",
      "Doors, windows, beams. If it's wood and it's on this street, I've probably mended it.",
    ],
    chat: [
      "The old carvers could make a window look like lace.",
      "Wood remembers the hand that shaped it.",
      "Sal for the beams, it doesn't bend. Lighter wood for the window lattice.",
    ],
    request: {
      want: { wood: 6 },
      ask: "Bring me 6 good pieces of wood and I'll carve you a window frame of your own.",
      reminder: "6 pieces of wood and you'll have the finest window below the street.",
      thanks:
        "Here, a carved frame. Leave a space for it in your next house and it will look like it was always there.",
      reward: "Ramesh Kaka carved you window frames: you can build a town house.",
    },
    gift: { items: { wood: 2 }, line: "Offcuts. Too short for me, fine for your fire." },
    houseLines: { 5: "That's my window frame! It suits your house." },
  },
  kanchi: {
    id: "kanchi",
    name: "Kanchi Aama",
    np: "कान्छी आमा",
    role: "farmer",
    look: { cloth: 3, scarf: 3, height: 0.92, elder: true },
    intro: [
      "Who's that, climbing my terraces? Ah, the new neighbour. Come, come.",
      "Everyone calls me Kanchi Aama. These fields have fed my family for longer than I can remember.",
    ],
    chat: [
      "Plant before the rain and the hill does the watering for you.",
      "Mustard flowers turn the terraces yellow in winter. You'll see.",
      "A house is not a home until something grows beside it.",
    ],
    request: {
      want: { straw: 4 },
      ask: "My cow needs fresh bedding. Bring me 4 straw from the stacks in the fields and I'll give you seeds.",
      reminder: "4 straw for my cow, then the seeds are yours.",
      thanks:
        "Fresh straw, she'll sleep well tonight. Take these seeds: mustard greens, radish and beans. Plant them by your house.",
      reward: "Kanchi Aama gave you seeds: you can plant a kitchen garden.",
    },
    gift: { items: { straw: 3 }, line: "We cut more than we need this year. Take some straw." },
    houseLines: { 2: "Your house has grown! The new thatch looks good from down here." },
  },
  sita: {
    id: "sita",
    name: "Sita",
    np: "सीता",
    role: "potter",
    look: { cloth: 4, scarf: 4, height: 0.97 },
    intro: [
      "Oh! Sorry, my hands are all clay. I'm Sita.",
      "I make pots, water jars and roof tiles. The clay down by the pond is the best on this hill.",
    ],
    chat: [
      "Wet clay is honest. It shows every mistake.",
      "Straw and ash keep the fire even. Too hot and the pots crack.",
      "If you ever want to try the wheel yourself, it's right here.",
    ],
    request: {
      want: { clay: 5 },
      ask: "Bring me 5 clay from the pond bank and I'll fire you a stack of roof tiles.",
      reminder: "5 clay from the pond, and the kiln is ready for your tiles.",
      thanks: "Good red clay. Here are your tiles. With these you can roof a proper brick house.",
      reward: "Sita fired you roof tiles: you can build a brick house.",
    },
    gift: { items: { clay: 2 }, line: "I dug too much clay this morning. Here." },
    houseLines: { 4: "My tiles look good on your roof!" },
  },
  bikash: {
    id: "bikash",
    name: "Bikash",
    np: "विकास",
    role: "plays chungi all day",
    look: { cloth: 5, scarf: 5, height: 0.7, child: true },
    intro: [
      "Hey! Do you know how to play chungi?",
      "I'm Bikash. I can do twenty kicks without dropping it. Well, almost twenty.",
    ],
    chat: [
      "My sister says I should study. I say chungi is also studying. Studying kicks.",
      "When the kites come out at Dashain, I'm flying mine right off the ridge!",
      "Have you seen the mountains when the clouds go? You can see the snow from here.",
    ],
    request: {
      want: { stone: 3 },
      ask: "Can you bring me 3 stones? I want to make a proper goal by the chautari.",
      reminder: "3 stones for my goal, please!",
      thanks: "A real goal! Here's my best trick: watch the ball, not your foot.",
      reward: "Bikash says you're his favourite neighbour.",
    },
  },
};

export interface Memory {
  /** How many times you've talked. */
  talks: number;
  /** When you first met and last spoke, ms since 1970. */
  firstAt: number;
  lastAt: number;
  /** 0 to 100. */
  friendship: number;
  /** You did what they asked. */
  helped: boolean;
  /** Your house level and home score the last time they saw them. */
  sawHouse: number;
  sawHome: number;
  /** Last day they gave you a gift (YYYY-MM-DD, local clock). */
  giftDay?: string;
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

const GENERAL_HOUSE_LINES: Record<number, string> = {
  2: "Your mud house got bigger! I saw the new thatch from the street.",
  3: "A stone house now! You're becoming a real hill person.",
  4: "Those red tiles on your roof catch the evening light.",
  5: "Your house looks like it belongs on the bazaar street now. Carved windows and all!",
};

export function friendshipLabel(f: number) {
  if (f < 15) return "Just met";
  if (f < 40) return "Neighbour";
  if (f < 75) return "Friend";
  return "Close friend";
}

/** The calendar day of a time on the player's own clock, as YYYY-MM-DD. */
export function dayKey(ms: number) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export interface TalkResult {
  memory: Memory;
  lines: string[];
  /** What a friend handed you this visit, if anything. */
  gift: Cost | null;
}

/**
 * Talk to someone. Pure: give it what they remember (or nothing if you've
 * never met), your home and the time; get back their new memory and lines.
 */
export function converse(
  def: VillagerDef,
  memory: Memory | undefined,
  home: HomeLevels,
  now: number,
): TalkResult {
  if (!memory) {
    const m: Memory = {
      talks: 1,
      firstAt: now,
      lastAt: now,
      friendship: 5,
      helped: false,
      sawHouse: home.house,
      sawHome: homeScore(home),
    };
    return { memory: m, lines: [...def.intro, def.request.ask], gift: null };
  }
  const lines: string[] = [];
  const gap = now - memory.lastAt;
  const newVisit = gap > 6 * HOUR;
  // Calendar days on the player's clock, so "yesterday" means yesterday.
  const days = Math.round((Date.parse(dayKey(now)) - Date.parse(dayKey(memory.lastAt))) / DAY);
  if (days >= 7)
    lines.push(
      `${def.look.child ? "Where did you go?" : "There you are!"} I haven't seen you for ${days} days. I was starting to wonder.`,
    );
  else if (days >= 2) lines.push(`Namaste! I haven't seen you for ${days} days.`);
  else if (days === 1) lines.push("Namaste! You were here yesterday too, good to see you.");
  else if (newVisit) lines.push("Namaste again!");

  const score = homeScore(home);
  if (home.house > memory.sawHouse)
    lines.push(
      def.houseLines?.[home.house] ??
        GENERAL_HOUSE_LINES[home.house] ??
        "Your house keeps growing!",
    );
  else if (score > memory.sawHome)
    lines.push("I hear you've been busy building down there. Good work.");

  let friendship = memory.friendship + (newVisit ? 4 : 1);
  let gift: Cost | null = null;
  let giftDay = memory.giftDay;
  const today = dayKey(now);
  if (memory.helped && def.gift && memory.friendship >= 30 && giftDay !== today) {
    gift = def.gift.items;
    giftDay = today;
    lines.push(def.gift.line);
  }

  if (!memory.helped) lines.push(def.request.reminder);
  else if (lines.length < 2)
    lines.push(def.chat[hash(`${def.id}:${memory.talks}`) % def.chat.length]);

  friendship = Math.min(100, friendship);
  return {
    memory: {
      ...memory,
      talks: memory.talks + 1,
      lastAt: now,
      friendship,
      sawHouse: home.house,
      sawHome: score,
      giftDay,
    },
    lines,
    gift,
  };
}
