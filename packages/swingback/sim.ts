import { Game, PLACES, SKILLS, courseOf, play } from "./src/index";
const only = process.argv[2]; const N = +(process.argv[3] ?? 4); const skills = (process.argv[4] ?? "clumsy,average,expert").split(",");
for (const p of PLACES) { if (only && only !== "all" && p.id !== only) continue; const c = courseOf(p.id); console.log(`== ${p.id} long ${c.end.toFixed(0)} holds ${c.holds.length} suns ${c.suns} figs ${c.fruit.length}`);
 for (const n of skills) { const sk = (SKILLS as any)[n]; const at: Record<string, number> = {}; let falls = 0, sec = 0, fin = 0, sc = 0, sw = 0, th = 0, ch = 0, tp = 0; const secs: number[] = [];
  for (let k = 0; k < N; k++) { const g = new Game(c); const r = play(g, sk, 100 + k, 900); falls += r.falls; sec += r.seconds; fin += +r.finished; sc += r.score; sw += r.sweet / r.releases; th += r.thrown; ch += r.bestChain; tp += r.tossedPast; secs.push(Math.round(r.seconds)); if (!r.finished) console.log("   stuck at", g.farthest.toFixed(0), g.mode);
   for (const s of r.fellAt) { const h = [...c.holds].reverse().find((x) => x.s < s - 5 && x.way === "main"); const key = `${h?.kind}@${h?.s.toFixed(0)}`; at[key] = (at[key] ?? 0) + 1; } }
  const worst = Object.entries(at).sort((a, b) => b[1] - a[1]).slice(0, 7).map(([a, b]) => `${a}:${(b / N).toFixed(1)}`).join(" ");
  console.log(`${n.padEnd(8)} fin ${fin}/${N} t ${(sec / N).toFixed(0)}s [${secs}] falls ${(falls / N).toFixed(1)} past ${tp} score ${(sc / N).toFixed(0)} chain ${(ch / N).toFixed(0)} sweet ${(sw / N).toFixed(2)} thrown ${(th / N).toFixed(0)}\n     ${worst}`); } }
