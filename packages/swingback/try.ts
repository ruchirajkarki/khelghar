import { Builder, Game, play, SKILLS } from "./src/index";
const flat = (gap: number, opts = {}) => { const b = new Builder("t"); b.branch(0); for (let i = 0; i < 25; i++) b.branch(gap, { u: i % 2 ? 2.5 : -2.5, ...opts }); return b.done(); };
const step = (gap: number) => { const b = new Builder("t"); b.branch(0).gait(3.4); for (let i = 0; i < 12; i++) b.branch(gap, { bare: true }); return b.done(); };
for (const [name, mk] of [["flat", flat], ["step", step]] as const)
  for (const gap of name === "flat" ? [8, 9, 10, 11, 12, 13, 14] : [14, 16, 18, 20, 22]) {
    let row = `${name} ${gap}: `;
    for (const sk of Object.values(SKILLS)) {
      const c = mk(gap); let falls = 0, sec = 0, fin = 0, sw = 0, rel = 0;
      const N = 4;
      for (let k = 0; k < N; k++) { const r = play(new Game(c), sk, k + 1, 240); falls += r.falls; sec += r.seconds; fin += +r.finished; sw += r.sweet; rel += r.releases; }
      row += `${sk.name} fin ${fin}/${N} falls ${(falls / N).toFixed(1)} t ${(sec / N).toFixed(0)}s v ${(c.end * N / sec).toFixed(1)} sweet ${(sw / rel).toFixed(2)} | `;
    }
    console.log(row);
  }
