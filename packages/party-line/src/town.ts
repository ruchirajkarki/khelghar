/** Kettle Gap: one road, one mine, sixteen telephones. */

/** The jacks, left to right and top to bottom as they sit on the board. */
export const LINES = [
  "valley",
  "hut",
  "farm",
  "church",
  "office",
  "pithead",
  "bunk",
  "depot",
  "surgery",
  "store",
  "bakery",
  "school",
  "hotel",
  "constable",
  "reed",
  "crane",
] as const;
export type LineId = (typeof LINES)[number];

export type VoiceId = "low" | "man" | "woman" | "old";

export interface Person {
  /** What the paper strip over the jack says. */
  label: string;
  /** Who usually answers it. */
  name: string;
  voice: VoiceId;
  /** Playback speed of the voice, so no two sound the same. */
  pitch: number;
  /** What everybody knows about them: the pencil note on the back of the label. */
  note: string;
  /** Picking up a phone that rang by itself. */
  hello: string;
  /** Told that it isn't who they wanted. */
  notMe: string;
  /** Small talk, for when nobody knows who rang whom. */
  small: [string, string];
}

export const TOWN: Record<LineId, Person> = {
  valley: {
    label: "Valley",
    name: "Dot",
    voice: "woman",
    pitch: 1.04,
    note: "Dot, the operator down in the valley. All long distance goes through her.",
    hello: "Valley exchange, Dot speaking.",
    notMe: "This is the valley, dear. You want somebody uphill.",
    small: ["It's raining down here. You can keep your snow.", "I've a sandwich waiting. Go on."],
  },
  hut: {
    label: "Pass hut",
    name: "Nils",
    voice: "low",
    pitch: 0.94,
    note: "Nils Aaker watches the weather and ploughs the pass. Alone since October.",
    hello: "Pass hut. Is somebody lost?",
    notMe: "Wrong place. Nobody up here but me and the shovel.",
    small: ["I had a bird on Tuesday.", "Say something else. Anything. How are your windows?"],
  },
  farm: {
    label: "Bray farm",
    name: "Agnes Bray",
    voice: "old",
    pitch: 1.0,
    note: "Agnes Bray, just below the mine. A creek, a goat, two horses and a hay sledge.",
    hello: "Bray farm. If it's the goat, I know.",
    notMe: "Not me, dear. I'm the one with the goat.",
    small: ["The goat's on the roof again. She likes the view.", "I was up. I'm always up."],
  },
  church: {
    label: "Church",
    name: "Mr Whitlow",
    voice: "low",
    pitch: 1.06,
    note: "The Reverend Whitlow. Rings the bell himself, which is why he can't hear.",
    hello: "Church. Speak up, I've been near the bell.",
    notMe: "The what? No, no. This is the church.",
    small: ["Did you say a goose?", "Very kind of you. Whatever it was."],
  },
  office: {
    label: "Mine office",
    name: "Mr Crane",
    voice: "man",
    pitch: 0.96,
    note: "Lionel Crane manages the mine for a company nobody has met.",
    hello: "Crane. This had better be tonnage.",
    notMe: "You have the wrong number. So does the exchange.",
    small: ["I'm a busy man.", "Is this going to take long?"],
  },
  pithead: {
    label: "Pithead",
    name: "Tob Reed",
    voice: "man",
    pitch: 0.9,
    note: "Tob Reed, foreman. Decides who goes down, and counts them back up.",
    hello: "Pithead. Reed.",
    notMe: "You've got the pithead. Mind your step.",
    small: ["Cold enough up here to snap a spoon.", "Can't talk long. I've fourteen men to count."],
  },
  bunk: {
    label: "Bunkhouse",
    name: "Joe Pasco",
    voice: "man",
    pitch: 1.1,
    note: "Where the miners sleep. Joe Pasco, nineteen, lights the stoves and gets the phone.",
    hello: "Bunkhouse! Joe. Sorry. I didn't mean to shout.",
    notMe: "It's only the bunkhouse. There's twelve of us and one kettle.",
    small: ["Somebody's singing. Can you hear that? I'm sorry.", "It's my turn with the kettle."],
  },
  depot: {
    label: "Depot",
    name: "Bruno Hatch",
    voice: "low",
    pitch: 1.0,
    note: "Bruno Hatch has the only truck in town, and the only chains.",
    hello: "Hatch.",
    notMe: "No. This is the depot.",
    small: ["Truck's fine.", "It's snowing. Well. You can see that."],
  },
  surgery: {
    label: "Surgery",
    name: "Dr Pell",
    voice: "woman",
    pitch: 0.92,
    note: "Dr Ada Pell. The only doctor on this side of the pass.",
    hello: "Surgery. What have you broken?",
    notMe: "Not unless you're ill. Are you ill?",
    small: ["Since you're there, how's the back?", "Drink some water. That's free."],
  },
  store: {
    label: "Store",
    name: "Gideon Ash",
    voice: "man",
    pitch: 1.02,
    note: "Gideon Ash sells everything, slightly dearer than last week.",
    hello: "Ash's. We're shut.",
    notMe: "This is the store. We're shut.",
    small: ["Lamp oil's going up. I'm only telling you.", "As you're on, you owe me for a broom."],
  },
  bakery: {
    label: "Bakery",
    name: "Marta Lind",
    voice: "woman",
    pitch: 1.1,
    note: "Marta Lind bakes at four and knows by five. Has a sister. Don't ask.",
    hello: "Bakery! Marta. What have you heard?",
    notMe: "Wrong oven, love. This is the bakery.",
    small: ["I've dough up to the elbow. Keep talking.", "You sound thin. Are you eating?"],
  },
  school: {
    label: "School",
    name: "Hanna Lind",
    voice: "woman",
    pitch: 0.98,
    note: "Hanna Lind teaches all nine classes at once. Has a sister. Don't ask.",
    hello: "The school. Miss Lind speaking.",
    notMe: "This is the school. Please check before you ring.",
    small: [
      "I have forty essays about snow.",
      "Do finish your sentence. Everyone else has gone to bed.",
    ],
  },
  hotel: {
    label: "Stag Hotel",
    name: "Odile Fenn",
    voice: "woman",
    pitch: 0.88,
    note: "Odile Fenn keeps the Stag: nine rooms, four guests, one loud boiler.",
    hello: "The Stag. Warm beds, warmish soup.",
    notMe: "This is the Stag. I can offer you a room instead.",
    small: ["The boiler says good evening.", "I've four guests and they're all in bed by eight."],
  },
  constable: {
    label: "Constable",
    name: "Percy Tull",
    voice: "man",
    pitch: 0.86,
    note: "Constable Percy Tull writes everything in the book.",
    hello: "Constable Tull. Is it an emergency or a goat?",
    notMe: "This is the law. You haven't done anything, have you?",
    small: ["I'll put that in the book.", "Quiet night. I don't trust it."],
  },
  reed: {
    label: "Reeds'",
    name: "Nell Reed",
    voice: "woman",
    pitch: 1.14,
    note: "Nell Reed, married to the foreman. Baby due after the new year.",
    hello: "Hello? Tob? No? Oh well.",
    notMe: "It's only Nell. You want somebody busier.",
    small: ["He's kicking. The baby, not Tob.", "I can't see my feet. Are they still there?"],
  },
  crane: {
    label: "Cranes'",
    name: "Vivian Crane",
    voice: "woman",
    pitch: 0.95,
    note: "Vivian Crane, married to the manager. Came from the city. Reads a great deal.",
    hello: "The Crane house. He isn't in.",
    notMe: "I'm afraid not. But do go on, it's very quiet here.",
    small: ["I've read everything in the house twice.", "What does one do here on a Wednesday?"],
  },
};

/** Things worth overhearing. Each is written on its owner's card once you know it. */
export const FACTS = {
  timber: { on: "bunk", text: "Says the props in Number Two are wet right through." },
  brownCreek: { on: "farm", text: "Her creek has run brown since Sunday. Timber in it." },
  nurse: { on: "crane", text: "Was a ward sister for six years." },
  binPaper: { on: "bunk", text: "Found a paper in the office bin: “not to be posted”." },
  feud: { on: "school", text: "Eleven years not speaking to Marta. It's about a recipe book." },
  shy: { on: "depot", text: "He's the breather. He rings the Stag and can't say a word." },
  craneKnows: { on: "office", text: "Knows about the water. Has told the men it's damp." },
  passCloses: { on: "hut", text: "The pass shuts on Saturday night. For weeks." },
  letter: { on: "school", text: "Joe read it to her: the water in Number Two will break through." },
  leaving: { on: "office", text: "Wants the truck for Saturday night. One way, for one." },
  wavering: { on: "pithead", text: "Has a bad feeling about Number Two, and no proof." },
  hospital: { on: "surgery", text: "The valley hospital wants her on Saturday night." },
} as const satisfies Record<string, { on: LineId; text: string }>;
export type Fact = keyof typeof FACTS;
