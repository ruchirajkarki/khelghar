/** Prints the best way through every room, and says where a player could get stuck. */

import { buildRoom, LEVELS, POWER_OF, solveRoom, survey } from "../src/index";

const only = process.argv[2];
for (const level of LEVELS) {
  if (only && level.id !== only) continue;
  const room = buildRoom(level);
  const began = performance.now();
  const way = solveRoom(room);
  const took = Math.round(performance.now() - began);
  const without = level.needs.map((need) => {
    const less = solveRoom(room, {
      allow: (what, state) =>
        typeof need === "number"
          ? !(what.kind === "shift" && what.dim === need)
          : !(what.kind === "power" && POWER_OF[state.dim] === need),
    });
    return `${need}:${less ? "NOT NEEDED" : "ok"}`;
  });
  const traps = room.stages.map((_, i) => {
    const { states, stuck } = survey(room, i);
    return `${states}/${stuck.length}`;
  });
  const { moves, shifts, powers } = way ?? { moves: -1, shifts: -1, powers: -1 };
  const same =
    level.par.moves === moves && level.par.shifts === shifts && level.par.powers === powers;
  console.log(
    `${level.id.padEnd(14)} moves: ${moves}, shifts: ${shifts}, powers: ${powers}${same ? "" : "  (par is out of date)"}  ${without.join(" ")}  states/stuck ${traps.join(" ")}  ${took} ms`,
  );
  if (only)
    console.log(
      way?.acts.map((a) => ("way" in a ? a.way : "dim" in a ? a.dim : "POWER")).join(" "),
    );
}
