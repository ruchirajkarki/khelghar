/**
 * Seven nights at the board: every call, who it's for, and what is said if you
 * put it through. In `says`, A is whoever rang and B is whoever picked up; a
 * line ending in #fact is worth overhearing.
 *
 * `nudge` is what a caller says when asked again. It always names the label on
 * the board, so nobody has to guess (a test checks it).
 */

import type { Fact, LineId } from "./town";
import type { Flag, World } from "./world";

export interface Talk {
  when?: (w: World) => boolean;
  says: string;
  sets?: Flag[];
}

export interface Call {
  id: string;
  /** Seconds into the night. */
  at: number;
  from: LineId;
  /** Null: they only want a word with you. */
  to: LineId | null;
  ask: string;
  /** The ask in a word or two, pencilled on the ticket. */
  slip: string;
  nudge: string;
  /** The first one that fits is used. */
  talk: Talk[];
  /** Put through to somebody else on purpose (or by a happy accident). */
  wrong?: Partial<Record<LineId, Talk[]>>;
  when?: (w: World) => boolean;
  /** A line of advice shown while this call is waiting. */
  teach?: string;
}

/** Two lines nobody asked you to join. */
export interface Join {
  id: string;
  between: [LineId, LineId];
  from: number;
  to?: number;
  talk: Talk[];
}

const has = (f: Flag) => (w: World) => w.flags.includes(f);
const not = (f: Flag) => (w: World) => !w.flags.includes(f);

const readLetter: Talk = {
  says: `
A: I have a letter here, Mr Reed. It was in Mr Crane's bin.
B: I don't read other men's bins, Miss Lind.
A: Read this one. “The water behind Number Two will break through with the first heavy snow.”
B: Who signed it?
A: The company's own engineer. In October. #letter
B: October. He's had us down there since October.`,
  sets: ["reasonLetter"],
};

const creekToReed: Talk = {
  says: `
B: Reed. Who's this?
A: Agnes Bray. What's uphill of my creek and leaking timber into it?
B: ...What colour is it?
A: Brown as tea, since Sunday. With splinters. #brownCreek
B: That's our water, Mrs Bray. That's come through Number Two.
A: Then I'd like you to come and fetch it.`,
  sets: ["reasonCreek"],
};

const propsToReed: Talk = {
  says: `
B: Pithead. Reed.
A: Mr Reed, it's Joe. The props in Number Two are wet.
B: It's a mine, Joe.
A: Not damp. Wet. I put my thumb in one. #timber
B: On it?
A: In it. Up to the knuckle.
B: ...I'll look at them myself. Good lad.`,
  sets: ["reasonTimber"],
};

const passToPell: Talk = {
  says: `
A: Doctor? It's Nils. Nothing hurts. I only wanted to say it to somebody.
B: Say what, Nils?
A: The pass goes on Saturday night. Shut. Weeks, this time. #passCloses
B: So whoever is on the wrong side of it on Sunday...
A: Stays there till the thaw.
B: Then I shan't be going anywhere. Thank you, Nils. Eat something hot.`,
  sets: ["pellWarned"],
};

export const NIGHTS: { day: string; title: string; opening: string; calls: Call[] }[] = [
  {
    day: "Monday",
    title: "Number, please",
    opening:
      "Kettle Gap, the winter of 1953. One road, one mine, sixteen telephones. From tonight you work the board.",
    calls: [
      {
        id: "flour",
        at: 1.5,
        from: "bakery",
        to: "store",
        ask: "Evening! Is that somebody new? Give me the store, would you?",
        slip: "The store",
        nudge: "The store, love. Gideon Ash. It's written over the hole.",
        talk: [
          {
            says: `
B: Ash's. We're shut.
A: You answered.
B: Habit.
A: Two sacks of flour, Gideon.
B: Twelve and six.
A: It was eleven shillings on Friday.
B: It snowed on Saturday.`,
          },
        ],
      },
      {
        id: "kicks",
        at: 26,
        from: "reed",
        to: "surgery",
        ask: "The doctor, please. It's nothing. It's probably nothing.",
        slip: "The doctor",
        nudge: "Dr Pell, at the surgery. If she isn't busy.",
        talk: [
          {
            says: `
B: Surgery. What have you broken?
A: It's Nell. He kicks, Doctor. He's kicked all evening.
B: Good. That's his whole job.
A: Tob says he'll play football.
B: Tob isn't the pitch. Go to bed, Nell.`,
          },
        ],
      },
      {
        id: "goat",
        at: 40,
        from: "farm",
        to: "constable",
        ask: "The law, dear. And quickly, she's on the move.",
        slip: "The law",
        nudge: "The constable. Percy Tull. It's a police matter.",
        talk: [
          {
            says: `
B: Constable Tull. Is it an emergency or a goat?
A: It's both.
B: I'll put it in the book, Mrs Bray.
A: You put it in the book last week.
B: And?
A: And she ate the page.`,
          },
        ],
      },
      {
        id: "lesson1",
        at: 54,
        from: "bunk",
        to: "school",
        ask: "The school, please. If it isn't too late. It's for a lesson.",
        slip: "The school",
        nudge: "Miss Lind, at the school. She's expecting me. I think.",
        talk: [
          {
            says: `
B: You are four minutes late, Mr Pasco.
A: The shift ran over, miss.
B: Page six. From the top, with your finger under it.
A: “The cap... the cat... The captain sat.”
B: Better. He was very nearly a cat.
A: That did seem a lot of buttons for a cat.`,
            sets: ["lesson1"],
          },
        ],
      },
      {
        id: "soup",
        at: 74,
        from: "office",
        to: "crane",
        ask: "My wife.",
        slip: "His wife",
        nudge: "The Crane house. My own house. It's marked Cranes'.",
        talk: [
          {
            says: `
B: You'll be late.
A: I'll be late.
B: The soup is on the table.
A: Don't wait up.
B: I said the soup was, Lionel. I didn't say I was.`,
          },
        ],
      },
      {
        id: "breather1",
        at: 86,
        from: "depot",
        to: "hotel",
        ask: "The... the Stag. Please. Don't say who it is.",
        slip: "The Stag",
        nudge: "The Stag Hotel. Mrs Fenn. No. Yes. The Stag.",
        talk: [
          {
            says: `
B: The Stag. Warm beds, warmish soup.
A: ...
B: Hello?
A: ...
B: I can hear you breathing, whoever you are. You're very regular.`,
            sets: ["breather1"],
          },
        ],
      },
      {
        id: "weather",
        at: 98,
        from: "hut",
        to: "valley",
        ask: "Nils, up at the pass. The weather, for the valley.",
        slip: "The valley",
        nudge: "Dot, at the valley exchange. She writes it down for me.",
        talk: [
          {
            says: `
B: Go on then, Nils. What's it doing?
A: Snow by the weekend.
B: Much?
A: The glass says some. My knee says a lot.
B: I'll put down the knee.`,
          },
        ],
      },
    ],
  },
  {
    day: "Tuesday",
    title: "The little key",
    opening: "They say the last operator knew everything. They say it was why she left.",
    calls: [
      {
        id: "dot-key",
        at: 1.5,
        from: "valley",
        to: null,
        ask: "It's only Dot, down in the valley. How was your first night?",
        slip: "You",
        nudge: "Just you, dear.",
        teach: "Flip a key to open that line and listen",
        talk: [
          {
            says: `
A: Nobody tells you this, so I will. See the little key in front of each cord?
A: Flip it and you can hear them talk. You're not supposed to. Everybody does.
A: Do it while somebody's speaking. In a silence they hear the click.
A: And they never, ever forget a click.`,
          },
        ],
      },
      {
        id: "oil",
        at: 24,
        from: "store",
        to: "farm",
        ask: "Bray farm. She owes me for lamp oil.",
        slip: "Bray farm",
        nudge: "Agnes. Up at Bray farm. She'll pretend she's out.",
        teach: "Flip the key while they're talking",
        talk: [
          {
            says: `
B: Bray farm. If it's the goat, I know.
A: It's four gallons of lamp oil, Agnes. It's owing.
B: It isn't owing. It's maturing.
A: It's been maturing since August.
B: My creek's run brown since Sunday, Gideon. Is that yours too? #brownCreek
A: I don't stock creeks.
B: There's splinters in it. What's uphill of me?
A: Only the mine.`,
          },
        ],
      },
      {
        id: "props",
        at: 48,
        from: "bunk",
        to: "office",
        ask: "The mine office, please. It's about the props in Number Two. They're wet.",
        slip: "The mine office",
        nudge:
          "Mr Crane, at the mine office. I'd rather tell Mr Reed, but it's meant to go to the manager.",
        talk: [
          {
            says: `
B: Crane. This had better be tonnage.
A: It's Joe Pasco, sir. The props in Number Two are wet. Right through. #timber
B: Who else have you told?
A: Nobody, sir.
B: Good lad. Keep it that way. There's five pounds in it.
A: In the prop, sir?`,
            sets: ["hushed"],
          },
        ],
        wrong: { pithead: [propsToReed] },
      },
      {
        id: "needle",
        at: 60,
        from: "crane",
        to: "surgery",
        ask: "Dr Pell. If she's alone.",
        slip: "Dr Pell",
        nudge: "The surgery, please. I'm not ill. That's rather the point.",
        talk: [
          {
            says: `
B: Vivian. Are you ill?
A: Bored. Do you still need someone who can hold a needle steady?
B: You ran a ward for six years. You could hold me steady. #nurse
A: Lionel says a manager's wife doesn't.
B: Lionel has never had a boil lanced. Come on Monday.`,
            sets: ["needle"],
          },
        ],
      },
      { id: "fill2", at: 72, from: "store", to: "store", ask: "", slip: "", nudge: "", talk: [] },
      {
        id: "lesson2",
        at: 86,
        from: "bunk",
        to: "school",
        ask: "The school, please. Page nine tonight.",
        slip: "The school",
        nudge: "Miss Lind, at the school. For my reading.",
        talk: [
          {
            says: `
A: “The captain looked at the... we... wea-ther.”
B: And what did he think of it?
A: He didn't like it, miss.
B: Quite right. A sound man.
A: Miss, what's “not to be posted” mean?
B: That somebody has a secret, or no stamp. Why?
A: It's on a paper in the office bin. I light the stove with them. #binPaper
B: Then keep that one, Mr Pasco. Light the stove with page three.`,
            sets: ["lesson2"],
          },
        ],
      },
      {
        id: "breather-law",
        at: 98,
        from: "hotel",
        to: "constable",
        ask: "The constable. I've had a breather.",
        slip: "The constable",
        nudge: "Constable Tull. A man rings me up and breathes.",
        talk: [
          {
            says: `
B: Tell me about the breathing, Mrs Fenn.
A: In. Then out.
B: Did he sound tall?
A: He sounded polite.
B: I'll put “polite”. We'll have him by the weekend.`,
          },
        ],
      },
      {
        id: "plain",
        at: 112,
        from: "school",
        to: "store",
        ask: "The store. Two pounds of flour.",
        slip: "The store",
        nudge: "Mr Ash, at the store. Flour. It isn't a riddle.",
        talk: [
          {
            says: `
A: Two pounds of flour, Mr Ash. Plain.
B: Your sister sells it ready baked.
A: I know what my sister sells.
B: Eleven years, Hanna. Over a recipe book. #feud
A: Over a principle. It happened to have recipes in it.`,
          },
        ],
      },
      {
        id: "breather2",
        at: 124,
        from: "depot",
        to: "hotel",
        ask: "The Stag. It's... nobody.",
        slip: "The Stag",
        nudge: "The Stag Hotel. I won't be long. I never am.",
        talk: [
          {
            says: `
B: The Stag.
A: ...
B: It's you again.
A: ...
B: Well, sit down. I've four guests and a draught. Goodnight, breather.`,
            sets: ["breather2"],
          },
        ],
      },
    ],
  },
  {
    day: "Wednesday",
    title: "Whoever has the truck",
    opening: "The mine has taken the second kettle for the night shift. Nobody asked it to.",
    calls: [
      {
        id: "pell-out",
        at: 1.5,
        from: "surgery",
        to: null,
        ask: "Operator? Dr Pell. A word before I go out.",
        slip: "You",
        nudge: "Only you.",
        talk: [
          {
            says: `
A: I'm having my supper at the Stag. All evening, if I'm spared.
A: If anyone's dying, try me there. If they're only coughing, don't.`,
          },
        ],
      },
      {
        id: "oil-run",
        at: 13,
        from: "store",
        to: "depot",
        ask: "Whoever has the truck.",
        slip: "The truck",
        nudge: "Hatch. At the depot. Who else has a truck?",
        talk: [
          {
            says: `
B: Hatch.
A: Can you fetch my lamp oil on Friday?
B: If the road's open.
A: And if it isn't?
B: Then I can't.
A: You should write a book, Bruno.`,
          },
        ],
      },
      {
        id: "ankles",
        at: 27,
        from: "reed",
        to: "hotel",
        ask: "The doctor. Is she in tonight?",
        slip: "The doctor",
        nudge: "Oh, is she out? I heard she eats at the Stag Hotel on a Wednesday.",
        talk: [
          {
            says: `
B: Pell. My soup's getting cold.
A: My ankles are like loaves, Doctor.
B: Feet up. Higher than your heart. Who's cooking?
A: Tob.
B: Then God help the pair of you. Feet up anyway.`,
          },
        ],
      },
      {
        id: "head-office",
        at: 38,
        from: "office",
        to: "valley",
        ask: "Long distance. The company. And stay off the line.",
        slip: "Long distance",
        nudge: "The valley exchange, obviously. They'll pass me on.",
        talk: [
          {
            says: `
B: Head office. How much water, Crane?
A: A little. I've told the men it's damp. #craneKnows
B: Can you keep them in Number Two until Sunday?
A: For the bonus, I could keep them there till Easter.
B: And after Sunday?
A: After Sunday I'll be somewhere with palm trees.`,
          },
        ],
      },
      { id: "fill3b", at: 46, from: "store", to: "store", ask: "", slip: "", nudge: "", talk: [] },
      {
        id: "creek",
        at: 54,
        from: "farm",
        to: "constable",
        ask: "Somebody official. My creek's gone wrong.",
        slip: "Somebody official",
        nudge: "The constable will do. Though it's the pit it comes from.",
        talk: [
          {
            says: `
B: Constable Tull.
A: It's brown, Percy. With bits.
B: What sort of bits?
A: Bits of timber. #brownCreek
B: I'll put it in the book.
A: Will that stop it?
B: No. But it'll be in the book.`,
            sets: ["creekInBook"],
          },
        ],
        wrong: {
          pithead: [creekToReed],
          office: [
            {
              says: `
B: Crane.
A: Your mine's in my creek.
B: I'll look into it personally, Mrs Bray.
A: Bring a bucket.`,
            },
          ],
        },
      },
      {
        id: "buns",
        at: 66,
        from: "church",
        to: "bakery",
        ask: "The bakery! About the buns! Can you hear me?",
        slip: "The bakery",
        nudge: "The BAKERY! Miss Lind! The one with the BUNS!",
        talk: [
          {
            says: `
A: Four dozen buns for Sunday, please!
B: What kind, Mr Whitlow?
A: Yes, very kind!
B: Currants?
A: No, no current. We've candles.`,
          },
        ],
      },
      { id: "fill3", at: 78, from: "store", to: "store", ask: "", slip: "", nudge: "", talk: [] },
      {
        id: "boiler",
        at: 90,
        from: "hotel",
        to: "depot",
        ask: "Somebody who can mend a boiler. It's that or an exorcist.",
        slip: "A mender",
        nudge: "Mr Hatch, at the depot. He's good with things that rattle.",
        talk: [
          {
            says: `
B: H-Hatch.
A: Mr Hatch, my boiler's knocking.
B: Yes.
A: Could you come and look at it?
B: Yes.
A: You breathe very regularly, Mr Hatch. #shy
B: ...Yes.`,
            sets: ["boiler"],
          },
        ],
      },
      {
        id: "dot-join",
        at: 106,
        from: "valley",
        to: null,
        ask: "Dot again. Are you busy? You look busy.",
        slip: "You",
        nudge: "Just you, dear.",
        teach: "Plug one cord into any two lines to join them",
        talk: [
          {
            says: `
A: Here's the best trick on the board. Say two people ought to talk, and won't.
A: Take one cord. Plug one end into each. Both phones ring.
A: And each of them thinks the other one rang.
A: I've married off two couples that way. One of them twice.`,
          },
        ],
      },
    ],
  },
  {
    day: "Thursday",
    title: "My sister",
    opening: "The lamps in Number Two are lit all night now. You can see them from the window.",
    calls: [
      {
        id: "sister",
        at: 2,
        from: "bakery",
        to: "school",
        ask: "My sister. Before I change my mind.",
        slip: "Her sister",
        nudge: "Hanna. At the school. There's only the one, thank heaven.",
        when: not("sisters"),
        talk: [
          {
            when: has("sistersMet"),
            says: `
B: The school.
A: You didn't ring me the other night, did you?
B: No. Did you ring me?
A: No.
B: ...I was glad somebody did. #feud
A: Page forty, Hanna. It's in your handwriting. Come and get your book.
B: Keep the book. I'll come and get some bread.`,
            sets: ["sisters"],
          },
          {
            says: `
B: The school. Miss Lind speaking.
A: Miss Lind speaking too.
B: ...Marta.
A: It's about Mother's recipe book. #feud
B: You said I stole it.
A: You did steal it. Then I stole it back. Page forty's in your writing.
B: The plum cake.
A: I've never got it right. Come and show me.`,
            sets: ["sisters"],
          },
        ],
      },
      {
        id: "road",
        at: 14,
        from: "hut",
        to: "depot",
        ask: "The man with the chains. He'll want to know this.",
        slip: "The chains",
        nudge: "Hatch, at the depot. It's about the road.",
        talk: [
          {
            says: `
B: Hatch.
A: It's Nils. She'll shut on Saturday night. The pass.
B: For the night?
A: For weeks. Nothing over it and nobody out. #passCloses
B: Right.
A: You could stay on a bit, Bruno. If you like. I've got soup.
B: ...What kind?`,
          },
        ],
        wrong: { surgery: [passToPell] },
      },
      {
        id: "tull-asks",
        at: 28,
        from: "constable",
        to: null,
        ask: "Operator. Constable Tull. A police matter.",
        slip: "You",
        nudge: "You, operator. The law needs you.",
        talk: [
          {
            says: `
A: This breather at the Stag. If he rings tonight, don't put him through to her.
A: Put him through to me instead. I'll do the rest.
A: I've sharpened a pencil.`,
          },
        ],
      },
      {
        id: "letter",
        at: 40,
        from: "bunk",
        to: "school",
        ask: "The school. It isn't a lesson. Well, it is. It's that paper.",
        slip: "The school",
        nudge: "Miss Lind, at the school. Please. I've got it under my shirt.",
        talk: [
          {
            when: (w) => w.flags.includes("lesson1") || w.flags.includes("lesson2"),
            says: `
A: I've got it here, miss. It's to Mr Crane. I'll go slow.
B: Take your time. Finger under it.
A: “The water... behind Number Two... will break through... with the first heavy snow.” #letter
B: ...Mr Pasco, who else has seen this?
A: Nobody, miss. I've only just been able to.
B: Bring it to me. And that was beautifully read.`,
            sets: ["letterRead"],
          },
          {
            says: `
A: It's all long words, miss. I missed too many lessons.
B: Then bring it on Friday and we'll look at it.
A: Friday it's my turn with the stove. It might get used.
B: Mr Pasco. Do not burn it.
A: No, miss. I'll try, miss.`,
            sets: ["letterBurnt"],
          },
        ],
      },
      {
        id: "moths",
        at: 54,
        from: "crane",
        to: "office",
        ask: "My husband. He'll say he's busy.",
        slip: "Her husband",
        nudge: "Mr Crane. At the mine office. As ever.",
        talk: [
          {
            says: `
B: I'm busy.
A: You've had the suitcases down from the loft.
B: Moths.
A: Both suitcases? #leaving
B: They're large moths, Vivian.`,
          },
        ],
      },
      {
        id: "breather3",
        at: 64,
        from: "depot",
        to: "hotel",
        ask: "The Stag. Please. I've nearly got it, this time.",
        slip: "The Stag",
        nudge: "The Stag Hotel. Mrs Fenn. I've been practising.",
        talk: [
          {
            says: `
B: The Stag. Is that my breather?
A: ...Muh.
B: I beg your pardon?
A: Muh. Muh. Goodnight. #shy
B: Goodnight! Well. That's progress.`,
            sets: ["breather3"],
          },
        ],
        wrong: {
          constable: [
            {
              says: `
B: Constable Tull. You're caught, sir.
A: Percy? It's Bruno.
B: Bruno! What are you breathing at Mrs Fenn for?
A: I get as far as her name. Then it all goes. #shy
B: Write it down, man. Then read it out. It's how I do court.
A: ...That's good, that.`,
              sets: ["coached"],
            },
          ],
        },
      },
      { id: "fill4b", at: 71, from: "store", to: "store", ask: "", slip: "", nudge: "", talk: [] },
      {
        id: "papers",
        at: 78,
        from: "office",
        to: "constable",
        ask: "Tull. Now.",
        slip: "Tull",
        nudge: "The constable. Do I have to spell it?",
        talk: [
          {
            says: `
B: Constable Tull.
A: Somebody has been in my bin.
B: Is there a lock on the bin, sir?
A: It's a bin.
B: I'll put “bin, open”.`,
          },
        ],
      },
      { id: "fill4", at: 92, from: "store", to: "store", ask: "", slip: "", nudge: "", talk: [] },
      {
        id: "practice",
        at: 104,
        from: "reed",
        to: "pithead",
        ask: "My husband. Tell him he isn't in trouble.",
        slip: "Her husband",
        nudge: "Tob. Up at the pithead. He'll be counting somebody.",
        talk: [
          {
            says: `
B: Reed. Nell? Is it time?
A: No. It's only practice.
B: How do you know?
A: Because if it were time I wouldn't be asking where you put the good scissors.
B: ...I've got a bad feeling about Number Two, Nell. And no proof of it. #wavering
A: Then come home and have it here.`,
          },
        ],
      },
    ],
  },
  {
    day: "Friday",
    title: "One way",
    opening: "First snow that means it. Somebody has been round the school twice in the dark.",
    calls: [
      {
        id: "one-way",
        at: 2,
        from: "office",
        to: "depot",
        ask: "The man with the truck. Quietly.",
        slip: "The truck",
        nudge: "Hatch. The depot. And I'd rather you forgot it.",
        talk: [
          {
            says: `
B: Hatch.
A: Saturday night. The station. One way.
B: Pass won't last past midnight.
A: Then be early. I'll pay double.
B: For two?
A: For one. #leaving`,
            sets: ["craneHired"],
          },
        ],
        wrong: {
          crane: [
            {
              says: `
A: Saturday night, the station, one way. How much?
B: That depends, Lionel. Is there room for me?
A: ...Vivian.
B: Yes. It's in the book under C. #leaving`,
              sets: ["caughtOut"],
            },
          ],
        },
      },
      {
        id: "show-letter",
        at: 15,
        from: "school",
        to: "office",
        when: has("letterRead"),
        ask: "Mr Crane, at the mine office. I have something of his. He'll want to explain it.",
        slip: "The mine office",
        nudge: "The mine office, please. One ought to ask the man himself first. Oughtn't one?",
        talk: [
          {
            says: `
A: Mr Crane, I have a letter of yours. About water. #letter
B: Ah. A clerk's joke, Miss Lind. In very poor taste.
A: It's signed by an engineer.
B: Send it over and I'll have him spoken to.
A: ...I suppose that's the proper way.
B: It's the only way.`,
            sets: ["letterLost"],
          },
        ],
        wrong: {
          pithead: [readLetter],
          constable: [
            {
              says: `
B: Constable Tull.
A: I asked for... Never mind. You'll do. Have you a pencil?
B: Always.
A: “The water behind Number Two will break through with the first heavy snow.” #letter
B: Slower. This is going in the book.
A: In pencil?
B: Miss Lind. For this, I'll use ink.`,
              sets: ["letterInBook"],
            },
          ],
        },
      },
      {
        id: "lonely",
        at: 28,
        from: "hut",
        to: "church",
        ask: "Anyone. It doesn't matter who. The church, if they're up.",
        slip: "Anyone",
        nudge: "The church will do. Or anyone who's sitting on their own.",
        talk: [
          {
            says: `
A: It's Nils. The pass shuts tomorrow night. #passCloses
B: A moth's bite?
A: The PASS. It SHUTS.
B: Then put some butter on it!
A: ...Thank you. That does help, somehow.`,
          },
        ],
        wrong: {
          surgery: [passToPell],
          farm: [
            {
              says: `
B: Bray farm. If it's the goat, I know.
A: It's Nils. From the pass. I'm not ringing about anything.
B: Good. Neither am I. What can you see up there?
A: Snow. One light. I think it might be yours.
B: Hold on, I'll wave the lamp. Well?
A: ...Oh. Yes. That's you.`,
              sets: ["friends"],
            },
          ],
        },
      },
      { id: "fill5b", at: 34, from: "store", to: "store", ask: "", slip: "", nudge: "", talk: [] },
      {
        id: "sewing",
        at: 40,
        from: "crane",
        to: "reed",
        ask: "Mrs Reed. If she's awake.",
        slip: "Mrs Reed",
        nudge: "Nell Reed. It's marked Reeds'. Not her husband, please.",
        talk: [
          {
            says: `
B: Hello? Tob? No? Oh well.
A: It's Vivian Crane. I wondered how the lodger was.
B: He's got hiccups. The whole of me's going.
A: I used to deliver them, you know. Dozens. #nurse
B: Then talk to me about anything else, please.
A: Tell me about the men. The night shift. What are they called?`,
            sets: ["names"],
          },
        ],
      },
      {
        id: "shift",
        at: 52,
        from: "office",
        to: "pithead",
        ask: "Reed. Not the wife. The other one.",
        slip: "Reed",
        nudge: "The pithead. Where he's paid to be.",
        talk: [
          {
            says: `
A: Full shift on Sunday night. Number Two.
B: There's water in it, Mr Crane.
A: There's a bonus in it, Mr Reed.
B: Fourteen men. I'd want a reason not to, and I've only got a feeling. #wavering
A: Then we agree.`,
          },
        ],
      },
      {
        id: "says-it",
        at: 66,
        from: "depot",
        to: "hotel",
        ask: "The Stag. I've got it written down.",
        slip: "The Stag",
        nudge: "The Stag Hotel. Before the ink runs.",
        talk: [
          {
            when: (w) =>
              w.flags.includes("coached") ||
              w.flags.filter((f) => f.startsWith("breather")).length >= 2,
            says: `
B: The Stag.
A: “Mrs Fenn. This is Bruno Hatch. I am reading this out.”
B: ...Go on, Mr Hatch.
A: “I like your soup and your boiler and you. Not in that order.” #shy
B: Which order?
A: It doesn't say. I'll have to write another page.
B: Bring it to supper. Saturday. Every Saturday.`,
            sets: ["courting"],
          },
          {
            says: `
B: The Stag.
A: “Mrs Fenn. This is...” I've dropped it. It's gone under the truck.
B: Who is this?
A: ...Nobody. Goodnight. #shy`,
          },
        ],
      },
      { id: "fill5", at: 80, from: "store", to: "store", ask: "", slip: "", nudge: "", talk: [] },
      {
        id: "raisins",
        at: 92,
        from: "reed",
        to: "bakery",
        ask: "The bakery. It's urgent. It's raisins.",
        slip: "The bakery",
        nudge: "Marta, at the bakery. The baby wants raisins.",
        talk: [
          {
            says: `
B: Bakery! What have you heard?
A: That you've a raisin loaf left.
B: For you or for him?
A: He hasn't got teeth, Marta.
B: Then it's for you. I'll send it round. Eat it lying down.`,
          },
        ],
      },
      {
        id: "dot-dials",
        at: 104,
        from: "valley",
        to: null,
        ask: "Dot. Sit down for this one.",
        slip: "You",
        nudge: "You, dear.",
        talk: [
          {
            when: (w) => w.clicks >= 2,
            says: `
A: They're putting dials in down here. No operator. You just turn a number.
A: And head office has had a letter from your town. About clicks.
A: One or two more of those and you'll have a machine sitting in your chair.
A: So mind that key, will you? I'd miss you.`,
          },
          {
            says: `
A: They're putting dials in down here. No operator. You just turn a number.
A: A dial won't know that the doctor's at the Stag, will it?
A: I told them that. They wrote it down as “sentimental”.`,
          },
        ],
      },
    ],
  },
  {
    day: "Saturday",
    title: "One truck",
    opening:
      "The pass shuts at midnight. Everybody in town has just thought of something they need.",
    calls: [
      {
        id: "hospital",
        at: 2,
        from: "valley",
        to: "surgery",
        ask: "It's Dot. The hospital down here wants your doctor. Just for tonight, they say.",
        slip: "The doctor",
        nudge: "Dr Pell. At the surgery. They're short of hands.",
        talk: [
          {
            when: has("pellWarned"),
            says: `
B: Surgery. What have you broken?
A: Can you cover the ward tonight, Doctor? Home by Sunday. #hospital
B: Nils says the pass shuts at midnight. I'd be home by March.
A: Oh! Nobody told us that.
B: Nobody ever tells the valley anything. Try the army.`,
          },
          {
            says: `
B: Surgery. What have you broken?
A: Can you cover the ward tonight, Doctor? Home by Sunday. #hospital
B: Is the pass open?
A: It was when I looked.
B: Then I'll go down with the mail sledge. One night can't hurt.`,
            sets: ["pellAway"],
          },
        ],
      },
      {
        id: "inspector",
        at: 14,
        from: "school",
        to: "valley",
        when: (w) => w.flags.includes("letterRead") && !w.flags.includes("letterLost"),
        ask: "Long distance. The Inspector of Mines, in the city. I have decided to be rude.",
        slip: "Long distance",
        nudge: "Through the valley exchange, please. Before I become polite again.",
        talk: [
          {
            says: `
B: Inspector Quill's office. Quill.
A: I teach nine classes, Inspector, so I'll use short words.
A: “The water behind Number Two will break through with the first heavy snow.” #letter
B: Who has read this?
A: The manager. And a boy who learned to read this week.
B: Miss Lind, I'm writing this down as we speak. All of it.`,
            sets: ["inspector"],
          },
        ],
      },
      {
        id: "crane-truck",
        at: 30,
        from: "office",
        to: "depot",
        when: not("craneStays"),
        ask: "The truck. Now. I'm in some hurry.",
        slip: "The truck",
        nudge: "Hatch! The depot! What do they pay you for?",
        talk: [
          {
            when: has("courting"),
            says: `
B: Hatch.
A: I'm ready. Bring it round.
B: Can't. I've got supper.
A: I'll pay you triple.
B: It's a very good supper, Mr Crane.
A: I'm offering you ninety pounds!
B: She's doing the soup.`,
          },
          {
            says: `
B: Hatch.
A: I'm ready. Bring it round. Lights off.
B: I'd not get back over till the thaw.
A: Ninety pounds.
B: ...One bag. And you're holding the shovel. #leaving`,
            sets: ["truckGone"],
          },
        ],
      },
      { id: "fill6b", at: 22, from: "store", to: "store", ask: "", slip: "", nudge: "", talk: [] },
      {
        id: "stay",
        at: 38,
        from: "crane",
        to: "office",
        when: not("truckGone"),
        ask: "My husband. Quickly, please. While I still have one.",
        slip: "Her husband",
        nudge: "The mine office. He's packing. Before he gets that truck.",
        talk: [
          {
            when: has("truckGone"),
            says: `
B: ...
A: Lionel?
A: ...It's only the cleaner's cat, on the desk. He's gone.`,
          },
          {
            when: has("names"),
            says: `
B: I'm just leaving. For home. In a manner of speaking.
A: Ames. Bekker. Two Cobbs. Daley. Pasco.
B: What is that?
A: It's your Sunday shift. I learned their names. Can you say one?
B: ...Pasco lights my stove.
A: Then unpack, Lionel, and tell Tob Reed what you know.
B: ...Yes. All right. Yes.`,
            sets: ["craneStays", "reasonCrane"],
          },
          {
            says: `
B: I'm just leaving.
A: I know. I hope there's room for your conscience.
B: Vivian, it's a mine. They're always wet.
A: It'll be hand luggage, then.`,
          },
        ],
      },
      { id: "fill6", at: 54, from: "store", to: "store", ask: "", slip: "", nudge: "", talk: [] },
      {
        id: "whoever",
        at: 66,
        from: "farm",
        to: "office",
        when: not("reasonCreek"),
        ask: "Whoever runs that mine. It's in my kitchen now.",
        slip: "Who runs the mine",
        nudge: "The mine office, I suppose. Or whoever sends the men down. You choose, dear.",
        talk: [
          {
            says: `
B: Crane.
A: Your mine's in my kitchen, Mr Crane.
B: I'm sure it's only snow melt.
A: In December?
B: It's been an unusual December.`,
          },
        ],
        wrong: { pithead: [creekToReed] },
      },
      {
        id: "supper",
        at: 78,
        from: "hotel",
        to: "store",
        ask: "The store. I need candles. For a reason.",
        slip: "The store",
        nudge: "Gideon Ash, at the store. Two candles. Don't you start.",
        talk: [
          {
            when: has("courting"),
            says: `
B: We're shut.
A: Two candles, Gideon. The tall ones.
B: Is it a power cut?
A: It's Bruno Hatch.
B: ...I'll send them round. No charge. Tell nobody.`,
          },
          {
            says: `
B: We're shut.
A: Two candles, Gideon. The lights keep dipping.
B: Sixpence each.
A: They were fourpence.
B: The lights weren't dipping.`,
          },
        ],
      },
      {
        id: "decide",
        at: 92,
        from: "pithead",
        to: "reed",
        ask: "Home, please. I've got to say something out loud.",
        slip: "Home",
        nudge: "Nell. It's marked Reeds'. I only want to hear her voice.",
        talk: [
          {
            when: (w) => reasons(w) >= 2,
            says: `
B: Tob?
A: I'm calling it off, Nell. Tomorrow. Nobody goes into Number Two.
B: What will Mr Crane say?
A: He can say it to me. I've two good reasons now. One I'd have argued with.
B: Come home. I've got raisin bread.`,
          },
          {
            when: (w) => reasons(w) === 1,
            says: `
B: Tob?
A: I've half a reason to stop tomorrow's shift. Half's not enough to cost them the bonus. #wavering
B: What would be enough?
A: One more thing I could hold in my hand.
B: Then listen out for it.`,
          },
          {
            says: `
B: Tob?
A: I'm sending them down tomorrow, and I don't like it. #wavering
B: Did somebody say something?
A: Nobody's said a thing. That's what I don't like.
B: Come home, love.`,
          },
        ],
      },
    ],
  },
  {
    day: "Sunday",
    title: "Party line",
    opening: "The pass is shut. The snow is up to the sills. Whoever is here is here.",
    calls: [
      {
        id: "dot-last",
        at: 1.5,
        from: "valley",
        to: null,
        ask: "Dot. This line won't last the hour, so listen.",
        slip: "You",
        nudge: "You, dear. Quick.",
        talk: [
          {
            says: `
A: When the river took our bridge in '38, I opened every key at once.
A: Every cord on the board turns into one line. The whole town in one room.
A: A party line. You can only do it when it matters.
A: Good luck, dear. You've been the best company I nev...`,
          },
        ],
      },
      {
        id: "early",
        at: 22,
        from: "reed",
        to: "surgery",
        when: not("pellAway"),
        ask: "The doctor. It isn't practice.",
        slip: "The doctor",
        nudge: "Dr Pell! The surgery! He's coming early!",
        talk: [
          {
            says: `
B: Surgery.
A: It isn't practice, Doctor.
B: How far apart?
A: About as far apart as this sentence is... long. Oh.
B: Boil a kettle and swear at it. I'm getting my coat.`,
            sets: ["baby"],
          },
        ],
      },
      {
        id: "early-crane",
        at: 22,
        from: "reed",
        to: "crane",
        when: has("pellAway"),
        ask: "Somebody who knows about babies. The doctor's over the pass and he's coming now!",
        slip: "Who knows babies?",
        nudge: "Mrs Crane was a nurse! It's marked Cranes'! Please!",
        talk: [
          {
            says: `
B: The Crane house.
A: You said you used to deliver them. Dozens, you said.
B: I did. Why?
A: Would you like... to do... one more?
B: Boil a kettle, Nell. I'm getting my coat.`,
            sets: ["baby"],
          },
        ],
      },
      {
        id: "bell",
        at: 34,
        from: "church",
        to: "store",
        ask: "The store! I've lost a glove! Hello?",
        slip: "The store",
        nudge: "Mr ASH! At the STORE! It's a LEFT one!",
        talk: [
          {
            says: `
A: Have you a left glove, Mr Ash?
B: I've a pair.
A: A pear? No, a glove!
B: Four shillings.
A: Ah! It's in my pocket. Bless you.`,
          },
        ],
      },
    ],
  },
];

/** Tob Reed's reasons to keep his men out of Number Two. He needs two. */
export function reasons(w: World): number {
  return w.flags.filter((f) => f.startsWith("reason")).length;
}

/** Ordinary evenings. Each night picks one, so no two winters are quite the same. */
export const FILLERS: Omit<Call, "at">[] = [
  {
    id: "f-ladder",
    from: "store",
    to: "church",
    ask: "The church. He has my ladder.",
    slip: "The church",
    nudge: "Mr Whitlow, at the church. Shout.",
    talk: [
      {
        says: `
A: You have my ladder, Vicar.
B: I'm not sad at all!
A: My LADDER.
B: Oh, the ladder! I'm up it.`,
      },
    ],
  },
  {
    id: "f-kettle",
    from: "bunk",
    to: "store",
    ask: "The store. We've had an accident with the kettle.",
    slip: "The store",
    nudge: "Mr Ash, at the store. We need a kettle. Or a very brave saucepan.",
    talk: [
      {
        says: `
B: We're shut.
A: How much is a kettle, Mr Ash?
B: What happened to the last one?
A: Somebody boiled a boot.
B: ...Fourteen shillings. The boot's extra.`,
      },
    ],
  },
  {
    id: "f-chess",
    from: "constable",
    to: "pithead",
    ask: "The pithead. It's my move.",
    slip: "The pithead",
    nudge: "Tob Reed, at the pithead. We play chess. It's not a crime.",
    talk: [
      {
        says: `
A: Bishop to king four.
B: You've not got a bishop, Percy. I took it on Sunday.
A: I'd like to report a theft.`,
      },
    ],
  },
  {
    id: "f-goat",
    from: "church",
    to: "farm",
    ask: "Bray farm! There's a goat in the vestry!",
    slip: "Bray farm",
    nudge: "Mrs Bray! Bray FARM! It's eating the hymns!",
    talk: [
      {
        says: `
B: Bray farm. If it's the goat, I know.
A: She's eaten “Abide With Me”!
B: Which verse?
A: She's still going!`,
      },
    ],
  },
  {
    id: "f-essay",
    from: "school",
    to: "constable",
    ask: "The constable. A question of fact.",
    slip: "The constable",
    nudge: "Constable Tull. I'm marking.",
    talk: [
      {
        says: `
A: Constable, a child has written that you once arrested a snowman.
B: He was loitering, Miss Lind.
A: ...Then I shall give it a tick.`,
      },
    ],
  },
  {
    id: "f-cough",
    from: "pithead",
    to: "surgery",
    ask: "The doctor. It's for one of the lads.",
    slip: "The doctor",
    nudge: "Dr Pell, at the surgery. It's a cough. It's always a cough.",
    talk: [
      {
        says: `
B: Describe the cough.
A: Like a dog in a bucket.
B: How big a dog?
A: Collie.
B: Honey, bed, and no shift tomorrow. If it's a mastiff, ring me.`,
      },
    ],
  },
  {
    id: "f-hens",
    from: "farm",
    to: "store",
    ask: "The store, dear. I've got horses to feed.",
    slip: "The store",
    nudge: "Gideon Ash, at the store. Before he puts it up again.",
    talk: [
      {
        says: `
A: Two bags of oats. For the horses.
B: What do you still need two horses for?
A: The hay sledge. It goes where Bruno's truck won't.
B: Everything's quicker with a truck.
A: Not if it's in a ditch, dear.`,
      },
    ],
  },
  {
    id: "f-guest",
    from: "hotel",
    to: "bakery",
    ask: "The bakery. One of my guests has opinions.",
    slip: "The bakery",
    nudge: "Marta, at the bakery. It's about the rolls.",
    talk: [
      {
        says: `
A: Room four says the rolls are too soft.
B: Too soft for what?
A: He didn't say. He was eating.
B: Tomorrow he gets yesterday's.`,
      },
    ],
  },
  {
    id: "f-book",
    from: "crane",
    to: "school",
    ask: "The school. I should like to borrow a book. Any book.",
    slip: "The school",
    nudge: "Miss Lind, at the school. I'm down to the seed catalogue.",
    talk: [
      {
        says: `
A: Have you anything I haven't read?
B: “Sums for the Lower Fourth.”
A: How does it end?
B: Remainder one.
A: Oh, that's sad. I'll take it.`,
      },
    ],
  },
  {
    id: "f-chair",
    from: "constable",
    to: "store",
    ask: "The store. It concerns a chair.",
    slip: "The store",
    nudge: "Gideon Ash, at the store. He sold me a chair. I was sitting in it at the time.",
    talk: [
      {
        says: `
A: The chair has broken, Gideon.
B: Were you on it?
A: I'm the law. I sit down when I like.
B: It's a milking stool, Percy.`,
      },
    ],
  },
  {
    id: "f-hymn",
    from: "bakery",
    to: "church",
    ask: "The church, love. It's about Sunday. I'll shout.",
    slip: "The church",
    nudge: "Mr Whitlow, at the church. Hold the thing away from your ear.",
    talk: [
      {
        says: `
A: What time's the service, Vicar?
B: Yes, they're very nervous!
A: What TIME?
B: Lime? No, just the usual candles.`,
      },
    ],
  },
  {
    id: "f-gloves",
    from: "pithead",
    to: "store",
    ask: "The store. Fourteen pairs of gloves.",
    slip: "The store",
    nudge: "Ash, at the store. My lads' hands are blue.",
    talk: [
      {
        says: `
A: Fourteen pairs of gloves, Gideon.
B: Company account?
A: Mine.
B: ...They're half price today. Don't ask me why. I'll only change my mind.`,
      },
    ],
  },
  {
    id: "f-bath",
    from: "bunk",
    to: "hotel",
    ask: "The Stag, please. We've drawn straws for a bath.",
    slip: "The Stag",
    nudge: "The Stag Hotel. Mrs Fenn does baths on Fridays. And Fridays only.",
    talk: [
      {
        says: `
A: How much is a bath, Mrs Fenn?
B: A shilling. Two if it's twelve of you.
A: One after the other, Mrs Fenn!
B: Then the last one pays for the tub.`,
      },
    ],
  },
  {
    id: "f-stars",
    from: "hut",
    to: "school",
    ask: "The school. It's a question. About stars.",
    slip: "The school",
    nudge: "The teacher. At the school. She'd know.",
    talk: [
      {
        says: `
A: There's a bright one over the pass. What is it?
B: Where, exactly?
A: Left of the chimney.
B: At this hour, that will be Jupiter.
A: Oh, good. I've been calling it Susan.`,
      },
    ],
  },
];

/** Two people who ought to talk. Tried in order; anyone else just gets muddled. */
export const JOINS: Join[] = [
  {
    id: "sisters-early",
    between: ["bakery", "school"],
    from: 1,
    to: 3,
    talk: [
      {
        when: not("sistersMet"),
        says: `
A: Bakery!
B: This is the school.
A: ...
B: ...Did you ring me?
A: You rang me.
B: I did not.
A: Well. Since you're there. It's cold, isn't it?
B: Very. #feud`,
        sets: ["sistersMet"],
      },
    ],
  },
  {
    id: "sisters",
    between: ["bakery", "school"],
    from: 4,
    talk: [
      {
        when: not("sisters"),
        says: `
A: Bakery!
B: Marta. You rang.
A: I never. Oh, Hanna, does it matter who rang?
B: ...No. I don't believe it does. #feud
A: Page forty's in your writing. Come and show me.`,
        sets: ["sisters"],
      },
      {
        says: `
A: Is it a half teaspoon or a whole one?
B: It's Mother's handwriting. It's whatever you're brave enough for.`,
      },
    ],
  },
  {
    id: "creek-reed",
    between: ["farm", "pithead"],
    from: 2,
    talk: [
      { when: not("reasonCreek"), ...creekToReed },
      {
        says: `
A: It's browner, Mr Reed.
B: I know, Mrs Bray. I'm looking at where it comes from.`,
      },
    ],
  },
  {
    id: "props-reed",
    between: ["bunk", "pithead"],
    from: 2,
    talk: [
      {
        when: (w) => w.flags.includes("hushed") && !w.flags.includes("reasonTimber"),
        says: `
B: Joe? What's the matter?
A: Mr Crane gave me five pounds not to tell you about the props.
B: What about the props?
A: They're wet right through. I put my thumb in one. #timber
B: Give him back his five pounds, lad.
A: I've bought a kettle.
B: Then make some tea. I'm going down to look.`,
        sets: ["reasonTimber"],
      },
      {
        when: (w) => w.night >= 3 && !w.flags.includes("reasonTimber"),
        ...propsToReed,
      },
      {
        says: `
A: Mr Reed? The lads say goodnight.
B: All twelve?
A: One's singing it.`,
      },
    ],
  },
  {
    id: "letter-reed",
    between: ["school", "pithead"],
    from: 4,
    talk: [
      {
        when: (w) => w.flags.includes("letterRead") && !w.flags.includes("reasonLetter"),
        ...readLetter,
        says: readLetter.says.replace(
          "I have a letter here",
          "Since we're talking, I have a letter here",
        ),
      },
    ],
  },
  {
    id: "letter-tull",
    between: ["school", "constable"],
    from: 4,
    talk: [
      {
        when: (w) =>
          w.flags.includes("letterRead") &&
          !w.flags.includes("letterLost") &&
          !w.flags.includes("letterInBook"),
        says: `
A: Constable. Have you your book there?
B: Always.
A: “The water behind Number Two will break through with the first heavy snow.” #letter
B: Slower. For this, I'll use ink.`,
        sets: ["letterInBook"],
      },
    ],
  },
  {
    id: "pass-pell",
    between: ["hut", "surgery"],
    from: 4,
    to: 6,
    talk: [{ when: (w) => !w.flags.includes("pellWarned"), ...passToPell }],
  },
  {
    id: "breather",
    between: ["depot", "hotel"],
    from: 3,
    talk: [
      {
        when: not("courting"),
        says: `
B: The Stag.
A: Hatch.
B: Mr Hatch! You rang me?
A: No. Yes. My... The phone did.
B: Then it's a clever phone. Come to supper, Mr Hatch. Bring your spanner. #shy
A: ...Yes.
B: Leave the breathing at home.`,
        sets: ["courting"],
      },
      {
        says: `
A: It's me.
B: I know it's you. I can hear you breathing.`,
      },
    ],
  },
  {
    id: "lamp",
    between: ["hut", "farm"],
    from: 2,
    talk: [
      {
        when: not("friends"),
        says: `
B: Bray farm. If it's the goat, I know.
A: Pass hut. Is somebody lost?
B: Not me. I'm in my kitchen. Are you?
A: I can see one light from here. I think it's yours.
B: Hold on, I'll wave the lamp. Well?
A: ...Oh. Yes. That's you.`,
        sets: ["friends"],
      },
      {
        says: `
A: I'm waving.
B: I see you, dear.`,
      },
    ],
  },
  {
    id: "names",
    between: ["crane", "reed"],
    from: 3,
    to: 6,
    talk: [
      {
        when: not("names"),
        says: `
A: The Crane house. He isn't in.
B: Nor's mine. It's Nell Reed.
A: We're married to the same mine, Mrs Reed.
B: Aren't we just. Shall I tell you who else is?
A: Please. All of them. I ought to know their names.`,
        sets: ["names"],
      },
    ],
  },
  {
    id: "conscience",
    between: ["office", "reed"],
    from: 5,
    to: 6,
    talk: [
      {
        when: (w) => !w.flags.includes("craneStays") && !w.flags.includes("truckGone"),
        says: `
A: Crane.
B: Oh! Mr Crane. It's Nell. Is Tob all right?
A: Why wouldn't he be?
B: You rang me. Late. When the mine rings late, it's only ever one thing.
A: ...He's quite all right, Mrs Reed.
B: Thank you. You've no idea. He'll be careful, won't he? You'd tell us?
A: ...Yes. I would. I'm going to.`,
        sets: ["craneStays", "reasonCrane"],
      },
    ],
  },
  {
    id: "coach",
    between: ["depot", "constable"],
    from: 2,
    to: 5,
    talk: [
      {
        when: (w) => !w.flags.includes("coached") && !w.flags.includes("courting"),
        says: `
B: Tull. Bruno, is that you breathing?
A: ...No.
B: It is. You're the breather!
A: I get as far as her name. Then it all goes. #shy
B: Write it down, man. Then read it out. It's how I do court.`,
        sets: ["coached"],
      },
    ],
  },
  {
    id: "marriage",
    between: ["crane", "office"],
    from: 1,
    to: 5,
    talk: [
      {
        says: `
A: Lionel?
B: Vivian. Did you ring?
A: I thought you had.
B: ...No.
A: No. I didn't really think so.`,
      },
    ],
  },
];

export interface PartyLine {
  who: LineId;
  need?: Need;
  when?: (w: World) => boolean;
  says: string;
}
/** What Tob Reed needs on Sunday night. */
export const NEEDS = {
  pit: "Tob Reed at the pithead",
  hands: "Hands to dig",
  wheels: "Something to carry people",
  doctor: "Somebody who can doctor",
  warm: "Somewhere warm",
} as const;
export type Need = keyof typeof NEEDS;

/** The last call: what each person says when the whole town is on one line. First match wins. */
export const PARTY: PartyLine[] = [
  {
    who: "pithead",
    need: "pit",
    when: (w) => reasons(w) >= 2,
    says: "Reed. Number Two's gone. Nobody was in it! But the water's coming down the hill, and the low houses are in its way.",
  },
  {
    who: "pithead",
    need: "pit",
    says: "Reed. Number Two's flooded. Fourteen men are behind the water. They're knocking. I can hear them knocking.",
  },
  {
    who: "bunk",
    need: "hands",
    when: (w) => reasons(w) >= 2,
    says: "Bunkhouse! All of us are here, thanks to you, Mr Reed. Twelve men, twelve shovels. We're dressed. Mostly.",
  },
  {
    who: "bunk",
    need: "hands",
    says: "Joe Pasco. I swapped shifts for my reading. There's five of us left up here, and we're already running.",
  },
  {
    who: "church",
    need: "hands",
    says: "The whole line can hear me? Good! Then hear this! ...That's the bell. Every door in the street's opening.",
  },
  {
    who: "depot",
    need: "wheels",
    when: (w) => !w.flags.includes("truckGone"),
    says: "Hatch. Chains are on. Engine's running. Where?",
  },
  {
    who: "farm",
    need: "wheels",
    says: "Agnes Bray. Two horses and a hay sledge, dear. They don't mind snow. The goat's coming too, I can't stop her.",
  },
  {
    who: "surgery",
    need: "doctor",
    when: (w) => w.flags.includes("baby"),
    says: "Pell. One baby and one mine. I've had worse Sundays. My coat's on.",
  },
  {
    who: "surgery",
    need: "doctor",
    says: "Pell. Bag's packed. Nobody is to be brave until I get there.",
  },
  {
    who: "crane",
    need: "doctor",
    when: (w) => w.flags.includes("pellAway"),
    says: "Vivian Crane. I ran a ward for six years. I'll want hot water, clean sheets, and nobody calling me Mrs.",
  },
  {
    who: "crane",
    says: "Vivian Crane. I'm bringing every blanket we own. We own a great many blankets.",
  },
  {
    who: "bakery",
    need: "warm",
    when: (w) => w.flags.includes("sisters"),
    says: "Marta! The ovens are lit and Hanna's here with me. Bring them in, bring everyone in.",
  },
  {
    who: "bakery",
    need: "warm",
    says: "Marta. The ovens are lit. It'll be a squeeze, but nobody ever froze in a bakery.",
  },
  {
    who: "school",
    need: "warm",
    says: "Miss Lind. The school stove is lit and I have nine classes' worth of floor. Wipe your feet.",
  },
  {
    who: "hotel",
    need: "warm",
    says: "The Stag. Nine rooms, hot soup, and for once the boiler's behaving. Bring them all.",
  },
  {
    who: "reed",
    when: (w) => w.flags.includes("baby"),
    says: "Tob, he's on his way, and so is help. You bring yours home and I'll see to mine.",
  },
  {
    who: "reed",
    says: "Tob, I'm here. I'm all right. I've got the kettle on. You bring them home.",
  },
  {
    who: "office",
    when: (w) => w.flags.includes("craneStays"),
    says: "Crane. I have the old drawings. There's a way in through Number One. I should have said so in October.",
  },
  {
    who: "constable",
    when: (w) => w.flags.includes("letterInBook"),
    says: "Tull. Road's clear, lamps are out along it. And I've got it all in the book. In ink.",
  },
  { who: "constable", says: "Tull. I'm putting lamps out along the road. Follow the lamps." },
  {
    who: "store",
    says: "Ash. Rope, lanterns, lamp oil. Take it. ...No charge. Don't make a thing of it.",
  },
  {
    who: "hut",
    says: "Nils. I can see the whole hill from here. I'll tell you where it's moving. I'm not going anywhere.",
  },
];

/** What Reed shouts when something is still missing. */
export const MISSING: Record<Exclude<Need, "pit">, string> = {
  hands: "Reed. I need more hands! The bunkhouse, or somebody ring that church bell!",
  wheels: "Reed. We can't carry them! Is Hatch at the depot? No? Then Bray farm, she's got horses!",
  doctor:
    "Reed. I need a doctor up here! The surgery! Or Mrs Crane, if Pell's away. She was a nurse!",
  warm: "Reed. They're soaked. Where can we take them? The bakery? The school? The Stag?",
};

export const factOf = (line: string): Fact | null =>
  (/#(\w+)\s*$/.exec(line)?.[1] as Fact | undefined) ?? null;
