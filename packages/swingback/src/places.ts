/**
 * The six places, from the tail to the crown. Gaps to know: 8 to 10 is easy,
 * 12 wants a good swing, 13 and 14 a fast one, 16 and more a footfall's throw.
 */
import { Builder, type Course } from "./course";

export interface Place {
  id: string;
  name: string;
  /** Said on arriving. */
  line: string;
  make: () => Course;
}

/** Zigzag boughs. */
function run(b: Builder, n: number, gap: number, wide: number, h = 0) {
  for (let i = 0; i < n; i++) b.branch(gap, { u: i % 2 ? wide : -wide, h });
  return b;
}

function tail(): Course {
  const b = new Builder("tail");
  b.into("moss").branch(0, { wide: 7 }).call();
  // The first jumps can hardly go wrong.
  b.branch(8.5, { wide: 7, h: -0.4 }).branch(9, { wide: 7 }).branch(9, { wide: 6, u: 1.5 });
  b.turn(-0.5, 50).branch(9.5, { u: -2 }).springy(10, { h: 0.5 }).branch(10.5, { h: 1, u: 2 });
  b.liana(11, { h: -1, long: 9 }).branch(13, { h: 0.5, wide: 7 });
  // The ground wakes: the first steps, felt over easy gaps, and then one that needs them.
  b.moment("steps").gait(3.6, 0.85).into("ferns");
  run(b, 3, 10, 1.5);
  b.fruit("leaf", 5, 0, 0).branch(10, { wide: 8 }).branch(15.5, { wide: 9 });
  b.branch(10).rest();
  b.side("up").springy(8, { u: 5, h: 2 }).branch(8, { u: 1.5, h: 3.5 }).fruit("sun", 6, 0, 1);
  b.branch(10, { h: 0.5, u: -2 }).back();
  b.branch(10.5, { u: -2 }).branch(10.5, { u: -1 }).turn(0.7, 60).branch(10, { h: -1 });
  // Down a mossy trunk.
  b.slide("trunk", [
    [5, 0, -3],
    [12, 0.5, -5],
    [22, -1, -9],
    [32, 1, -11.5],
    [39, 0, -11.2],
  ]);
  b.branch(9, { h: 3.2, wide: 7 }).branch(10, { h: 1 }).springy(10, { u: 2 });
  b.liana(11.5, { u: -2, h: 0, long: 10 })
    .liana(13, { u: 2, long: 10 })
    .branch(12, { h: 1 })
    .call();
  // Out along the tail itself, swinging from side to side.
  b.moment("tail-sway").lean(0.2, 150, 0.14).turn(-0.6, 70).climb(8, 140);
  run(b, 4, 10.5, 2);
  b.branch(16.5, { wide: 9 }).branch(10.5, { u: 1 }).rest();
  b.side("low").liana(8, { u: -4.5, h: -3, long: 7 }).fruit("sun", 5.5, 0, -0.8);
  b.springy(11, { u: 0.5, h: 0 }).back();
  b.branch(10, { u: 1.5 }).dead(10, { u: 1, h: 0.4 }).branch(10.5, { u: -2 });
  b.branch(17, { wide: 9 }).branch(17, { wide: 9 });
  b.springy(10, { h: 0.6 }).liana(12, { h: -0.5, long: 11 }).fruit("leaf", 7, 0, 0);
  run(b, 3, 11, 2, 0.3);
  // A hall of vines, each set swinging by the last.
  b.rest().moment("vines").turn(0.8, 80);
  b.liana(11.5, { u: 2, long: 12, h: -0.6 })
    .liana(14, { u: -3, long: 12 })
    .liana(14, { u: 3, long: 13 });
  b.branch(12.5, { h: 0.8, wide: 8 })
    .branch(17.5, { wide: 9 })
    .slide("trunk", [
      [5, 0, -3],
      [14, 2, -6.5],
      [26, 1, -11],
      [38, -2, -14],
      [46, -1, -13.8],
    ]);
  b.springy(9.5, { h: 3 }).branch(10.5, { u: -1.5 }).branch(17.5, { wide: 9, h: 0.5 }).call();
  // A last leap onto a bird.
  b.moment("bird").bird(12.5, [
    [8, 1, 0.5],
    [17, 3, 3],
    [26, 2, 5.5],
  ]);
  b.side("sky").springy(7, { u: 3, h: 4 }).fruit("sun", 5, 1, 1.8).back();
  b.branch(11, { h: -4, wide: 8 }).branch(11, { u: -2 }).branch(17, { wide: 9 }).branch(10);
  return b.done();
}

function ribs(): Course {
  const b = new Builder("ribs");
  b.into("mud").gait(3.5, 1).bone(0).call();
  b.bone(10, { h: 0.5 }).bone(10.5).turn(0.5, 60).bone(11, { h: 0.5 });
  b.branch(10, { u: 1 });
  // The first wall: run along the hide between two ribs.
  b.moment("wall").wall(8, 17, 1, 3).bone(8.5, { h: 0.5, u: -2.5 }).bone(11).rest();
  b.wall(8, 17, -1, 3, 0).wall(4, 17, 1, 3.2, 1).bone(9, { h: 0, u: -1 });
  b.bone(17, { h: 1 }).turn(-0.9, 80).branch(10, { u: -2 }).fruit("leaf", 5);
  b.side("high").springy(8, { u: -4, h: 2.5 }).bone(9.5, { u: -1, h: 4 }).fruit("sun", 5.5, 0, 0.6);
  b.springy(11, { u: 2, h: -2 }).back();
  b.bone(10.5, { h: -1 }).bone(11, { h: -1 }).springy(10.5, { u: 2 }).bone(12.5, { h: 1 });
  // Something itches.
  b.moment("scratch").call();
  b.branch(10.5, { u: -1.5 }).claw(
    11,
    [
      [9, 1, -1.5],
      [18, 2, 0],
      [26, 1, 4],
    ],
    5.2,
    { h: -0.5 },
  );
  b.bone(10, { h: -2.5, wide: 10 }).rest().branch(10, { u: 1.5 });
  b.slide("root", [
    [5, 0, -3],
    [13, 1.5, -5.5],
    [24, 3, -10],
    [36, 1, -13],
    [44, 0, -12.6],
  ]);
  b.bone(9, { h: 3 }).turn(0.8, 70).climb(9, 120).bone(11, { h: 0.5 }).bone(17.5, { h: 0.5 });
  b.wall(8, 19, -1, 3.2, 0.5);
  b.side("ledge").branch(6, { u: 4.5, h: 2 }).fruit("sun", 5, 1.5, 1.2).back();
  b.bone(9, { u: 2, h: 0 })
    .dead(10.5, { u: 1 })
    .dead(10.5, { u: -1.5, h: 0.4 })
    .bone(10.5, { h: 0.5 });
  b.moment("scratch").claw(
    11.5,
    [
      [8, -1, -1],
      [17, -2, 1],
      [25, -1, 5],
    ],
    4.8,
  );
  b.bone(10, { h: -3, wide: 10 }).rest().bone(17.5).bone(17.5, { h: 0.5 });
  b.branch(10, { u: 2 }).liana(11.5, { u: -1.5, long: 11, h: -0.5 });
  // The great ribs: footfall, throw, footfall, throw.
  b.moment("great-ribs").call().turn(-0.7, 120).bone(18, { h: 0.5 }).bone(18.5, { h: 0.5 });
  b.bone(18.5, { h: 0.5 }).bone(18.5).rest().springy(10.5, { u: 1.5 }).fruit("leaf", 5.5);
  b.slide("root", [
    [5, 0, -3],
    [15, -2, -7],
    [27, 1, -11.5],
    [40, 2, -14],
    [48, 0, -13.8],
  ]);
  b.bone(9.5, { h: 3 }).bone(11, { u: 1 }).branch(10);
  b.wall(10, 16, 1, 3, 0).wall(4, 16, -1, 3, 0.8).wall(4, 16, 1, 3, 0.8);
  b.bone(9, { h: -0.5, u: -1 }).fruit("leaf", 5).springy(10.5);
  b.side("spur").bone(9, { u: 4, h: 3, wide: 4 }).fruit("sun", 6, 1, 0.8).back();
  b.bone(11, { u: -1 }).bone(18.5, { h: 1 }).bone(11).branch(10);
  return b.done();
}

function flank(): Course {
  const b = new Builder("flank");
  b.into("pool").gait(3.4, 1).branch(0, { wide: 7 }).call();
  b.branch(9.5).fur(10, { u: 1.5 }).fur(9.5, { u: 1.5, h: 0.5 }).branch(10.5, { u: -2 });
  // Falling water, which a footfall shakes apart.
  b.moment("falls").water(6, 16, 1.6).branch(12.5, { h: -1, wide: 8 }).branch(10, { u: 2 });
  b.liana(11.5, { u: -2, long: 10 })
    .turn(0.7, 80)
    .water(6.5, 16, 1.6)
    .branch(13, { h: 0, wide: 8 });
  b.rest().fur(10, { u: 2 }).fur(9.5, { u: 1.5, h: 1 }).fur(9.5, { u: -1, h: 0.5 });
  b.side("behind").water(3, 8, 1.4).liana(8.5, { u: 4.5, h: -2, long: 7 }).fruit("sun", 5, 1, -1.4);
  b.springy(10.5, { u: -1.5, h: 2 }).back();
  b.branch(11, { u: -2 }).branch(17, { wide: 9, h: 0.5 });
  b.slide("trunk", [
    [5, 0, -3],
    [13, -2, -6],
    [24, -3, -11],
    [36, -1, -15],
    [47, 0, -17],
    [54, 0, -16.6],
  ]);
  // The sea. Every step is a wave.
  b.into("sea").moment("sea").call().gait(3.9, 1.1);
  b.branch(9.5, { h: 3, wide: 8 }).branch(10.5, { u: 1 }).lean(-0.22, 90).liana(11.5, { long: 11 });
  b.liana(13.5, { long: 11, u: 1 }).branch(12, { h: 0.5 }).fruit("leaf", 6).branch(18, { wide: 9 });
  b.bird(13, [
    [9, -2, -1],
    [19, -4, 0.5],
    [29, -3, 4],
    [38, 0, 5],
  ]);
  b.side("gull").springy(7, { u: -4, h: 3 }).fruit("sun", 5, -1, 1.6).back();
  b.branch(11, { h: -3, wide: 8 })
    .rest()
    .turn(-0.8, 90)
    .fur(10, { u: 2 })
    .fur(10, { u: 1, h: 0.5 });
  b.water(6, 18, 2)
    .branch(13.5, { u: -2, wide: 9 })
    .water(8.5, 18, 2)
    .branch(18, { wide: 9, h: 0.5 });
  b.springy(10.5, { u: -1.5 }).dead(11, { u: 1 }).branch(10.5, { h: 0.5 }).rest();
  // Behind the great fall: curtain after curtain, one footfall each.
  b.moment("great-fall").turn(0.9, 110).liana(11, { long: 12, h: -0.5 }).water(7, 20, 2);
  b.branch(14, { wide: 9, h: 0.5 }).water(9, 20, 2.4).branch(18, { wide: 9 }).water(9, 20, 2.4);
  b.branch(18, { wide: 9, h: 0.5 }).fruit("leaf", 6).fur(10, { u: 1.5 }).fur(9.5, { u: 1, h: 0.6 });
  b.bird(12, [
    [9, 1, 0],
    [18, 3, 1.5],
    [27, 2, 3.5],
  ]);
  b.branch(11, { h: -3, wide: 8 });
  // Out of the water, and it shakes itself like a dog.
  b.moment("shake").climb(10, 110).gait(2.6, 1.15).lean(0.36, 95, 0.55).into("ferns");
  b.branch(14.5, { wide: 9 })
    .branch(15.5, { wide: 9 })
    .branch(16, { wide: 9 })
    .branch(16, { wide: 9 });
  b.branch(14.5, { wide: 9 }).gait(3.4, 1).rest();
  b.side("shoulder").springy(8.5, { u: 4.5, h: 3 }).fur(9, { u: 1, h: 3 }).fruit("sun", 5, 0, 0.8);
  b.fur(9.5, { u: -2, h: -3 }).back();
  b.fur(10, { u: -1.5 })
    .liana(11, { long: 12, h: -0.5 })
    .liana(13.5, { long: 12 })
    .branch(12, { h: 1 });
  b.branch(11).branch(18, { wide: 9 }).branch(10);
  return b.done();
}

function spine(): Course {
  const b = new Builder("spine");
  const gusts = (long: number, across: number) => b.wind(long, { across, along: 1, every: 4.4 });
  b.into("mud").gait(3.2, 1.05).bone(0).call().climb(14, 160);
  b.bone(10.5, { h: 0.5 }).bone(10.5, { u: 1 }).branch(10.5, { u: -2 }).bone(17, { h: 0.5 });
  b.moment("storm");
  gusts(170, 5.5);
  b.branch(10, { u: 1 }).liana(11, { long: 10, u: 1 }).bone(12, { u: -1 }).dead(10.5, { u: 1 });
  b.bone(10.5, { u: -1, h: 0.5 }).rest().turn(0.8, 90);
  b.side("plate")
    .springy(8, { u: -4, h: 3 })
    .bone(9, { u: -1, h: 3.5, wide: 5 })
    .fruit("sun", 5.5, 0, 0.8);
  b.springy(10, { u: 2, h: -3 }).back();
  b.bone(11, { u: 1 }).wall(8, 18, 1, 3, 0.4).bone(9, { u: -1.5 }).bone(18);
  b.moment("bolt", -4).dead(10.5).dead(10.5, { u: 1.5 }).dead(10.5, { u: -1.5, h: 0.5 }).bone(10.5);
  // It leans into the wind.
  b.moment("lean").call().lean(0.42, 130);
  gusts(150, -7);
  b.bone(10, { u: 1 }).liana(11.5, { long: 12, u: 0.5 }).liana(13.5, { long: 12, u: 1 });
  b.liana(13.5, { long: 12, u: -1 }).bone(12, { h: 1 }).fruit("leaf", 6).rest();
  b.side("under")
    .fur(8.5, { u: 4.5, h: -2.5 })
    .fruit("sun", 5, 1.2, -1.6)
    .springy(11, { u: 0, h: 1 })
    .back();
  b.bone(11, { u: 1 }).bone(17.5, { h: 0.5 }).springy(10.5, { u: -1 }).bone(12.5, { h: 1.5 });
  b.slide("root", [
    [5, 0, -2.5],
    [12, 2, -5.5],
    [24, -2, -10],
    [36, 2, -14.5],
    [47, 0, -17],
    [54, 0, -16.4],
  ]);
  b.bone(9.5, { h: 3 }).lean(-0.42, 120).moment("lean");
  gusts(140, 7);
  b.wall(8, 18, -1, 3, 0.3).wall(4.5, 18, 1, 3.2, 1).bone(9, { u: -1, h: -0.3 }).rest();
  b.dead(10.5, { u: 1 }).bone(10.5).bone(18, { h: 0.5 }).liana(11, { long: 13, h: -0.5 });
  // The wind goes round behind you, and jumps go on and on.
  b.moment("tailwind")
    .bone(13.5, { h: 1 })
    .turn(-0.8, 120)
    .wind(120, { along: 9, up: 3, every: 0 });
  b.bone(20, { wide: 10 })
    .bone(22, { wide: 10, h: -0.5 })
    .springy(18, { wide: 7 })
    .bone(22, { wide: 10 });
  b.liana(17, { long: 13, h: -0.5 }).bone(19, { wide: 10, h: 0.5 }).rest();
  b.moment("bolt").bone(13.5, { h: 1.5 }).fruit("leaf", 5.5).gait(2.9, 1.2);
  b.bone(16.5).bone(16.5, { h: 0.5 }).bone(16.5, { h: 0.5 }).springy(10.5);
  b.side("top")
    .springy(8, { u: 3.5, h: 4 })
    .bird(8, [
      [8, 1, 3],
      [16, 0, 6],
    ]);
  b.fruit("sun", -8, 1, -5.4).back();
  b.bone(11.5, { h: 1 }).bone(18, { h: 0.5 }).bone(18).bone(11);
  return b.done();
}

function ears(): Course {
  const b = new Builder("ears");
  // It lies down: a last few slow steps, a long lean, and then only breath.
  b.roof(12).into("fluff").gait(4.2, 0.9).bone(0).call().moment("lie-down").lean(0.3, 60);
  b.fur(9.5, { u: 1 }).fur(9.5, { u: -1, h: 0.4 }).bone(17, { h: 0 }).fur(9.5, { u: 1.5 });
  b.gait(0, 0).moment("asleep").turn(-1, 110).fur(9.5, { u: -1.5 }).bone(10.5, { h: -0.5 });
  b.liana(11, { long: 12, u: 1.5 }).liana(13, { long: 12, u: -1.5 }).bone(12, { h: 0 }).rest();
  // Its breath: open a leaf and rise.
  b.fruit("leaf", 5, 0, 0)
    .fur(10)
    .fruit("leaf", 4.5, 0, 0.2)
    .moment("breath")
    .wind(34, { up: 15, along: 2 });
  b.bone(34, { h: 4, wide: 10 }).fur(9.5, { u: 1 });
  b.side("drum").fur(8, { u: 4.5, h: 1.5 }).fur(8.5, { u: 2, h: 2.5 }).fruit("sun", 5, 0, 0.5);
  b.fur(10, { u: -3, h: -1 }).back();
  b.fur(9.5, { u: -1 })
    .bone(10.5)
    .turn(1.2, 120)
    .slide("root", [
      [5, 0, -3],
      [13, -2, -6.5],
      [25, 1.5, -11],
      [38, -1.5, -15],
      [48, 0, -17],
      [55, 0, -16.4],
    ]);
  b.fur(9, { h: 3.2 }).call().liana(11, { long: 14 }).liana(14, { long: 14, u: 1.5 });
  b.liana(14, { long: 14, u: -1.5 }).bone(12.5, { h: 1 }).rest().fruit("leaf", 5, 0, 0.2);
  b.wall(8, 18, 1, 3, 0).wall(4, 18, -1, 3, 0.5).fur(8.5, { u: 2, h: 0 }).fruit("leaf", 5, 0, 0);
  b.bone(10.5, { h: -1 }).moment("breath").wind(42, { up: 15.5, along: 2.5 });
  b.side("chimney").fur(17, { u: 4, h: 5 }).fruit("sun", 5, 0.5, 1).back();
  b.bone(42, { h: 6, wide: 10 })
    .fur(10, { u: -1.5 })
    .fur(9.5, { u: -1, h: 0.5 })
    .dead(10, { u: 1.5 });
  b.bone(10.5, { h: 0.5 }).rest().springy(10.5, { u: 1 });
  b.side("nook")
    .fur(8.5, { u: -4.5, h: -1.5 })
    .fruit("sun", 5, -1, -0.8)
    .fur(10, { u: 1, h: 1.5 })
    .back();
  b.fur(10.5, { u: 1 }).liana(11, { long: 13, h: -0.5 }).bone(13, { h: 0.6 });
  // Down where it's darkest, the hairs hang long and sway with each breath.
  b.moment("deep").turn(-0.9, 110).liana(11, { long: 15, u: -2 }).liana(14.5, { long: 15, u: 3 });
  b.liana(14.5, { long: 15, u: -3 })
    .liana(14.5, { long: 15, u: 1.5 })
    .bone(13, { h: 1 })
    .fruit("leaf", 5);
  b.fur(9.5, { u: 1.5 }).fur(9.5, { u: 1, h: 0.4 }).fruit("leaf", 4.5, 0, 0.2).moment("breath");
  b.wind(38, { up: 15.5, along: 2.5 }).bone(38, { h: 5, wide: 10 }).fur(10).rest();
  // It wakes.
  b.moment("wake").call().lean(-0.25, 70, 0.3).gait(4, 1.2).climb(16, 130);
  b.bone(16.5, { h: 0.5 })
    .bone(17.5, { h: 0.5 })
    .fur(10, { u: 1.5 })
    .bone(18.5, { h: 0.5, wide: 10 });
  b.fur(9.5, { u: -1.5 }).bone(18.5, { wide: 10 }).bone(11);
  return b.done();
}

function crown(): Course {
  const b = new Builder("crown");
  b.into("ferns").gait(3.4, 1.1).branch(0, { wide: 7 }).call().climb(16, 190);
  b.branch(10).springy(10.5, { u: 1.5 }).branch(12, { h: 1, u: -1.5 }).branch(18, { wide: 9 });
  b.liana(11, { long: 11, h: -0.5 }).liana(13.5, { long: 11, u: 1.5 }).springy(12, { h: 0.6 });
  b.branch(12.5, { h: 1.5 }).rest().turn(0.9, 110).moment("birds");
  b.bird(12.5, [
    [9, 1, 0],
    [18, 2, 2],
    [27, 0, 4],
  ]);
  b.bird(
    10,
    [
      [9, -1, 0.5],
      [18, -3, 3],
      [27, -1, 5],
    ],
    { h: -3 },
  );
  b.side("nest").springy(7, { u: 3.5, h: 3.5 }).fruit("sun", 5, 0.5, 1.6).back();
  b.branch(11, { h: -3.5, wide: 8 }).call().branch(18, { wide: 9 }).branch(18, { wide: 9, h: 0.5 });
  b.fruit("leaf", 6).dead(10.5, { u: 1.5 }).dead(10.5, { u: -1.5 }).bone(10.5, { h: 0.5 }).rest();
  // The whole flock gets up.
  b.moment("flock")
    .turn(0.7, 120)
    .bird(12, [
      [9, 2, 0],
      [18, 4, 1.5],
      [26, 4, 3],
    ]);
  b.bird(
    10,
    [
      [9, -2, 0.5],
      [18, -5, 2],
      [26, -5, 3.5],
    ],
    { h: -2.5 },
  );
  b.bird(
    10,
    [
      [9, 1, 0.5],
      [18, 3, 2.5],
      [26, 2, 5],
    ],
    { h: -2.5 },
  );
  b.branch(11, { h: -4, wide: 9 }).branch(10.5, { u: -1.5 });
  // Along the brow, past the eye.
  b.moment("eye").turn(-1.2, 130).wall(8, 20, 1, 3, 0).bone(9, { u: -1.5 }).wall(8, 18, -1, 3, 0.3);
  b.wall(4.5, 18, 1, 3, 0.8).bone(9, { u: -1, h: 0 }).bone(18.5, { h: 0.5 });
  b.side("lash").fur(8, { u: 4.5, h: 2 }).fur(8.5, { u: 1, h: 2.5 }).fruit("sun", 5, 0, 0.6);
  b.fur(9.5, { u: -2, h: -2 }).back();
  b.fur(10, { u: 1 }).liana(11.5, { long: 13 }).liana(14, { long: 13 }).bone(12.5, { h: 1 }).rest();
  // Up through the antlers, one footfall to each.
  b.call().climb(18, 110).bone(17.5, { h: 0.5 }).bone(18, { h: 0.5 }).bone(18, { h: 0.5 });
  b.bone(18.5, { h: 0.5 }).springy(11).fruit("leaf", 5);
  b.side("tine")
    .springy(8, { u: -4, h: 4 })
    .bone(9, { u: -1, h: 4, wide: 5 })
    .fruit("sun", 5.5, 0, 1);
  b.springy(10.5, { u: 2, h: -3 }).back();
  b.bone(12, { h: 1 }).moment("tusk");
  // And the long tusk.
  b.slide("tusk", [
    [5, 0, -2.5],
    [14, 1, -6],
    [30, 4, -14],
    [48, 5, -22],
    [66, 2, -27],
    [82, -1, -28],
    [94, -1, -25.5],
    [102, 0, -22.5],
  ]);
  b.bird(
    13,
    [
      [8, 0, 2],
      [17, 1, 7],
      [27, 2, 12],
      [37, 1, 16],
      [46, 0, 18],
    ],
    { h: 2 },
  );
  b.branch(11, { h: -3, wide: 9 }).moment("family").call().branch(10.5, { wide: 7 }).springy(10.5);
  b.branch(12, { h: 1.5, wide: 8 }).branch(18, { wide: 10 }).branch(10, { h: 0.5, wide: 8 });
  return b.done();
}

export const PLACES: readonly Place[] = [
  {
    id: "tail",
    name: "The tail",
    line: "They're up at its head. You're down at its tail.",
    make: tail,
  },
  { id: "ribs", name: "Rib canyon", line: "Every so often, something itches.", make: ribs },
  { id: "flank", name: "The wet flank", line: "It is about to walk into the sea.", make: flank },
  { id: "spine", name: "The spine", line: "Hold on in the gusts. Go in the lulls.", make: spine },
  { id: "ears", name: "The ear caves", line: "It lies down to sleep. Go quietly.", make: ears },
  { id: "crown", name: "The crown", line: "You can hear all of them now.", make: crown },
];

const made = new Map<string, Course>();
/** A place's course. Built once. */
export function courseOf(id: string): Course {
  let c = made.get(id);
  if (!c) {
    c = PLACES.find((p) => p.id === id)!.make();
    made.set(id, c);
  }
  return c;
}
