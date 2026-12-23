/** What the town says in the morning, and how the winter turns out. */

import { reasons } from "./script";
import type { Flag, World } from "./world";

const has = (w: World, f: Flag) => w.flags.includes(f);
export const shiftOff = (w: World) => reasons(w) >= 2;
export const truthOut = (w: World) => has(w, "inspector") || has(w, "letterInBook");
export const MAX_CLICKS = 5;
/** Nobody bothers ringing if this share of calls goes nowhere. */
export const MAX_MISSED = 0.4;

export const ENDINGS = {
  nobody: {
    title: "Nobody rang",
    text: "They stopped using the telephone by Friday. On Sunday they ran from door to door in the snow instead, and it was slower, and it was cold, and they managed. The board is still there. It's very clean.",
    hint: "The town only leans on a board that answers.",
  },
  click: {
    title: "A click on the line",
    text: "In spring the company sent a grey box with a dial on it. It never listens, and it doesn't know that the doctor eats at the Stag on Wednesdays. Your chair went to the school, where it wobbles.",
    hint: "A key makes no sound to somebody who is talking.",
  },
  days: {
    title: "Three days",
    text: "It took three days with too few hands, and nobody slept. Everybody came home. But people looked at the hill differently after that, and by summer eleven of the sixteen telephones had stopped ringing.",
    hint: "On the last night, somebody has to bring everyone together.",
  },
  long: {
    title: "The long way up",
    text: "They heard the knocking until four in the morning. Then they heard voices, and then fourteen men came up the hill one at a time, and Tob Reed counted them twice. Number Two never opened again.",
    hint: "Tob Reed would have stopped that shift. He needed two good reasons.",
  },
  dry: {
    title: "High and dry",
    text: "The water came down an empty mine and stopped at the bakery step. The company called it an act of nature and sent a ham. Somebody up here knew better, and couldn't prove it.",
    hint: "The letter said it all. Somebody had to write it down, or hear it read.",
  },
  lit: {
    title: "Every lamp lit",
    text: "Nobody was in Number Two when it went. The Inspector read one letter aloud, and then he shut the company's office with his own padlock. In the thaw they strung a second wire over the pass. It still comes through your board first.",
    hint: "Everything went through your hands.",
  },
} as const;
export type EndingId = keyof typeof ENDINGS;

export function endingOf(w: World): EndingId {
  if (w.missed >= Math.max(1, w.calls * MAX_MISSED)) return "nobody";
  if (w.clicks >= MAX_CLICKS) return "click";
  if (!has(w, "rescued")) return "days";
  if (!shiftOff(w)) return "long";
  return truthOut(w) ? "lit" : "dry";
}

/** What you did that led here, in the order it happened. */
export function because(w: World): string[] {
  const out: string[] = [];
  const say = (when: boolean, text: string) => {
    if (when) out.push(text);
  };
  const end = endingOf(w);
  if (end === "nobody") return [`${w.missed} of ${w.calls} calls never got where they were going.`];
  say(end === "click", `They heard you listening ${w.clicks} times.`);
  say(has(w, "reasonTimber"), "You gave Joe Pasco to the foreman, not the manager.");
  say(
    has(w, "hushed") && !has(w, "reasonTimber"),
    "You put Joe through to Mr Crane, who paid him to keep quiet about the props.",
  );
  say(has(w, "reasonCreek"), "You let Agnes Bray tell the pithead about her creek.");
  say(
    has(w, "creekInBook") && !has(w, "reasonCreek"),
    "Agnes Bray's brown creek went into the constable's book, and stayed there.",
  );
  say(has(w, "letterBurnt"), "Joe missed his reading lessons, and lit the stove with the letter.");
  say(has(w, "reasonLetter"), "You had the letter read out to Tob Reed.");
  say(has(w, "letterLost"), "You put Miss Lind through to Mr Crane, and he took the letter back.");
  say(has(w, "letterInBook"), "The letter went into the constable's book. In ink.");
  say(has(w, "inspector"), "You got Miss Lind through to the Inspector before she became polite.");
  say(has(w, "reasonCrane"), "You put somebody on to Mr Crane who made him stay.");
  say(has(w, "truckGone"), "You found Mr Crane a truck.");
  say(has(w, "rescued"), "On Sunday you opened every key at once.");
  say(!has(w, "rescued"), "On Sunday not everyone who was needed got the call.");
  return out;
}

/** What became of people. */
export function epilogue(w: World): string[] {
  const doctor = has(w, "pellAway") ? "Vivian Crane" : "Dr Pell";
  return [
    has(w, "baby")
      ? `Nell and Tob had a boy at ten past five. ${doctor} delivered him. His middle name is Bell, after your telephone.`
      : "Nell and Tob had a boy at ten past five, with the kettle still on. His middle name is Bell, after your telephone.",
    has(w, "sisters")
      ? "Marta and Hanna Lind sell a plum cake on Saturdays. They argue about it all week."
      : "Marta and Hanna Lind still buy their flour separately. Twelve years next winter.",
    has(w, "courting")
      ? "Bruno Hatch and Odile Fenn were married in May. He got through his vows by reading them out."
      : has(w, "truckGone")
        ? "Bruno Hatch came back with the thaw. The Stag's telephone doesn't breathe any more, and Odile Fenn misses it."
        : "Somebody still rings the Stag on Thursdays and says nothing at all, very politely.",
    has(w, "letterRead")
      ? "Joe Pasco is on his ninth book. He says the captain comes out of it well."
      : "Joe Pasco still has the reader, open at page nine.",
    has(w, "craneStays")
      ? "Lionel Crane told the Inspector everything, in order, with dates. He stokes the school stove now, and knows every name in the bunkhouse."
      : has(w, "truckGone")
        ? "Lionel Crane sent one postcard. It had a palm tree on it. Vivian used it to light the fire."
        : "Lionel Crane was found on Monday, in his office, on his suitcase. The pass had shut with him on the wrong side of it.",
    has(w, "friends")
      ? "Every night at nine Agnes Bray waves a lamp, and up at the pass another one waves back."
      : "Nils Aaker saw nobody until April. He says the bird came twice.",
  ];
}

/** The morning paper, such as it is: what last night changed. */
export function morning(
  w: World,
  before: readonly Flag[],
  missed: number,
  clicks: number,
): string[] {
  const now = (f: Flag) => has(w, f) && !before.includes(f);
  const out: string[] = [];
  const say = (when: boolean, text: string) => {
    if (when) out.push(text);
  };
  say(
    now("reasonTimber"),
    "Tob Reed went down Number Two with a lamp and a penknife. He came up with a wet sleeve.",
  );
  say(
    now("hushed") && !has(w, "reasonTimber"),
    "There's a new kettle at the bunkhouse. Joe Pasco won't say who paid.",
  );
  say(
    now("reasonCreek"),
    "Tob Reed was seen at Bray farm, looking at the creek and then at the hill.",
  );
  say(
    now("creekInBook") && !has(w, "reasonCreek"),
    "The constable has written down that the creek is brown. The creek is still brown.",
  );
  say(now("sistersMet"), "Marta Lind asked, in front of customers, whether schools get draughty.");
  say(
    now("sisters"),
    "Hanna Lind walked into the bakery at eight. Nobody in the queue said a word for a whole minute.",
  );
  say(now("letterRead"), "Miss Lind has bought a very large envelope.");
  say(now("letterBurnt"), "The bunkhouse stove burned well this morning. A bit too well.");
  say(
    now("letterLost"),
    "Mr Crane's chimney was busy last night. Miss Lind has had second thoughts, and nothing left to have them about.",
  );
  say(now("letterInBook"), "Constable Tull has bought a second pen, and won't put the book down.");
  say(now("reasonLetter"), "The foreman has started counting his men twice.");
  say(now("inspector"), "Down in the city, an Inspector of Mines has cancelled his Monday.");
  say(now("coached"), "Bruno Hatch has asked the store for writing paper. The good kind.");
  say(now("courting"), "There's a clean shirt hanging in the depot window.");
  say(
    now("friends"),
    "Agnes Bray says there's a light up at the pass. She says it's always been there.",
  );
  say(now("names"), "Vivian Crane has a list of names pinned over the sink.");
  say(
    now("pellAway"),
    "Dr Pell went down with the mail sledge. The pass shut behind her at midnight.",
  );
  say(now("pellWarned"), "Dr Pell has crossed Saturday out of her diary and written “stay put”.");
  say(
    now("truckGone"),
    "The depot is empty. One set of tracks goes over the pass, and none come back.",
  );
  say(
    now("craneStays"),
    "Two suitcases are back in the Cranes' loft. The light was on in the mine office until dawn.",
  );
  if (out.length > 3) out.length = 3;
  say(clicks === 1, "Somebody heard a click on the line. They're mentioning it.");
  say(
    clicks > 1,
    `The line clicked ${clicks} times last night. People are starting to look at your window.`,
  );
  say(
    missed > 0 && missed < 3,
    missed === 1 ? "One call never got through." : "Two calls never got through.",
  );
  say(missed >= 3, `${missed} calls never got through. People have begun walking over instead.`);
  if (!out.length)
    out.push("Nothing happened, as far as anyone will tell you. The bread was good.");
  return out;
}
