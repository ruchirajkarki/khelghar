import { TILE } from "./constants";
import type { Script } from "./director";

/** How each room can be finished, played through the real rules by the tests. */
export const SOLUTIONS: Record<string, Script[]> = {
  "hold-the-door": [
    [0, (me) => me.to(2.5).wait(200)],
    [1, (me) => me.to(8.4).to(11.5)],
  ],
  shoulders: [
    [0, (me) => me.to(7.5).wait(200)],
    [1, (me) => me.to(6.5).wait(5).climb(7.5, 1.9).climb(8.8, 3).to(11.5)],
  ],
  "after-you": [
    // Pushes at the shut gate, on faith.
    [0, (me) => me.to(4.4).wait(150).push(1, 330)],
    [1, (me) => me.wait(10).to(5.4).climb(4.4, 1.9).climb(3.2, 3).to(2.5).wait(300)],
  ],
  "two-doors": [
    [0, (me) => me.to(1.5).wait(400)],
    [1, (me) => me.wait(20).to(4.4).wait(10).to(6.5).wait(300)],
    [2, (me) => me.wait(20).to(4.2).wait(30).to(5.8).hop(7.9).to(9.4).to(11.5)],
  ],
  "the-pillar": [
    [0, (me) => me.to(5.9).wait(500)],
    [1, (me) => me.wait(60).to(4.9).climb(5.9, 1.9).wait(400)],
    [2, (me) => me.wait(150).to(3.1).hop(5.9).hop(8.6).to(11.5)],
  ],
  "spare-part": [
    [0, (me) => me.wait(20).to(5.5).wait(400)],
    [1, (me) => me.to(4.4).grab().to(7.4).wait(20).to(10.5).wait(5).to(12)],
  ],
  "over-the-gap": [
    [0, (me) => me.wait(90).to(4.4).grab().throw(45)],
    [1, (me) => me.wait(5).hop().climb(2.5, 3).climb(1.5, 4).to(1.9).hop(4.3).to(10.6).to(12.5)],
  ],
  "stand-in": [
    [0, (me) => me.to(3.4).wait(130).to(7.5).wait(400)],
    [
      1,
      (me) =>
        me
          .wait(5)
          .to(4.6)
          .climb(3.4, 1.9)
          .climb(2.4, 3)
          .grab()
          .face(1)
          .throw(12)
          .wait(60)
          .to(4)
          .to(5)
          .grab()
          .to(6.5)
          .setDown()
          .hop(8.7)
          .to(12.5),
    ],
  ],
  "the-window": [
    [0, (me) => me.to(2.5).wait(130).to(1.8).grab().to(4.2).throw(45)],
    [
      1,
      (me) =>
        me
          .to(6.5)
          .wait(10)
          .to(8.5)
          .until((w) => w.on.has("o"))
          .to(12.5),
    ],
  ],
  relay: [
    [0, (me) => me.to(2.4).grab().to(1.5).face(1).wait(60).throw(40).wait(400)],
    [
      1,
      (me) =>
        me
          .wait(20)
          .to(4.4)
          .to(6.5)
          .until((w) => w.cogs[0].x > 7 * TILE)
          .to(7.6)
          .catch(60)
          .to(6.5)
          .face(1)
          .throw(32)
          .wait(400),
    ],
    [2, (me) => me.wait(70).to(4.4).to(8.4).wait(30).to(10.4).catch().to(12.5)],
  ],
  "going-up": [
    [0, (me) => me.to(1.5).wait(300)],
    [
      1,
      (me) =>
        me
          .to(6)
          .until((w) => w.solids[0].y >= 5 * TILE + 600)
          .to(7.2)
          .grab()
          .face(-1)
          .throw(20)
          .to(9.5)
          .wait(400),
    ],
    // Again, now that there is a cog to pick up.
    [
      0,
      (me) =>
        me
          .to(1.5)
          .until((w) => w.on.has("b"))
          .wait(60)
          .to(2.2)
          .grab()
          .wait(90)
          .to(10.6)
          .to(12.5),
    ],
  ],
  counterweight: [
    [0, (me) => me.to(2.4).grab().wait(120).to(3.6).wait(500)],
    [
      1,
      (me) =>
        me
          .to(2.8)
          .hop(5.5)
          .until((w) => w.solids[1].y > w.solids[1].homeY + 200)
          .hop(6.8)
          .until((w) => w.actor(1)!.y > 6.8 * TILE)
          .to(11.5),
    ],
  ],
  "the-ferry": [
    [0, (me) => me.to(2.4).wait(1200)],
    [
      1,
      (me) =>
        me
          .wait(5)
          .to(3.4)
          .climb(2.4, 1.9)
          .climb(1.5, 3)
          .grab()
          .wait(20)
          .face(1)
          .throw(22)
          .wait(150)
          .to(3.4)
          .wait(900),
    ],
    [
      2,
      (me) =>
        me
          .to(5.4)
          .catch()
          .until((w) => w.solids[0].x >= 12 * TILE)
          .to(14.5),
    ],
  ],
  ballast: [
    [2, (me) => me.to(5.6).hop(8.3).to(9.5).wait(900)],
    [0, (me) => me.to(5.6).wait(50).hop(6.5).wait(900)],
    [1, (me) => me.to(5.2).wait(110).hop(7.5).wait(900)],
    // Now there is somewhere to go at the top.
    [
      2,
      (me) =>
        me
          .to(5.6)
          .hop(8.3)
          .to(9.5)
          .until((w) => w.actor(2)!.y > 10.9 * TILE)
          .to(11.5)
          .wait(400),
    ],
    [
      3,
      (me) =>
        me
          .to(3.4)
          .until((w) => w.on.has("b"))
          .wait(30)
          .to(1.5),
    ],
  ],
  "long-pull": [
    [
      0,
      (me) =>
        me
          .to(1.5)
          .wait(60)
          .grab()
          .to(8.5)
          .climb(9.4, 2)
          .hop(7.6)
          .climb(6.5, 4)
          .climb(5.4, 5)
          .to(4.5)
          .push(-1, 500),
    ],
    [
      1,
      (me) =>
        me
          .to(8.4)
          .climb(9.5, 2)
          .to(10.6)
          .until((w) => w.solids[0].y > 2.9 * TILE)
          .to(12.4)
          .wait(200)
          .grab()
          .wait(300),
    ],
  ],
  "tick-tock": [
    [
      0,
      (me) =>
        me.to(1.5).wait(60).to(2.8).wait(60).to(1.5).wait(60).to(2.8).wait(60).to(1.5).wait(200),
    ],
    [
      1,
      (me) =>
        me
          .to(4.4)
          .to(7.4)
          .until((w) => w.solids[1].y > 3 * TILE)
          .to(10.4)
          .until((w) => w.solids[2].y > 3 * TILE)
          .to(12.5),
    ],
  ],
  "the-toll": [
    [0, (me) => me.to(6).hop(9.5).hop(12.3).grab().face(-1).throw(45).wait(20).to(13.5).wait(600)],
    [1, (me) => me.to(5.6).catch().to(1.5).wait(300)],
  ],
  piggyback: [
    [0, (me) => me.wait(60).to(9.5).wait(400)],
    [
      1,
      (me) =>
        me
          .hop()
          .until((w) => w.actor(0)!.x > 9 * TILE)
          .wait(20)
          .climb(10.8, 3)
          .to(11.5),
    ],
  ],
  "full-house": [
    [0, (me) => me.to(1.6).wait(600)],
    [1, (me) => me.to(2.6).wait(600)],
    [2, (me) => me.to(5.4).to(9.5).wait(600)],
    [3, (me) => me.wait(10).to(5.4).to(8.4).climb(9.5, 1.9).climb(10.8, 3).to(12.5)],
  ],
  "the-strike": [
    [0, (me) => me.to(1.6).wait(1200)],
    [1, (me) => me.to(2.6).wait(1200)],
    [2, (me) => me.wait(20).hop(6).to(7.6).to(10.9).wait(1200)],
    [3, (me) => me.wait(60).to(6).to(7.6).to(9.9).climb(10.9, 1.9).wait(1200)],
    [
      4,
      (me) =>
        me
          .wait(200)
          .to(5.4)
          .grab()
          .to(7.8)
          .throw(45)
          .hop(10.9)
          .hop(13.4)
          .grab()
          .to(13.5)
          .wait(10)
          .to(14.5),
    ],
  ],
};
