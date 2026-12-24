import { Game, SKILLS, daily, play } from "./src/index";
const [n, sk, from] = [+(process.argv[2] ?? 12), process.argv[3] ?? "average", +(process.argv[4] ?? 0)];
const t0 = Date.parse("2026-12-24"); const sc: number[] = [];
for (let i = from; i < from + n; i++) { const key = new Date(t0 + i * 864e5).toISOString().slice(0, 10); const d = daily(key); const g = new Game(d.course); const r = play(g, (SKILLS as any)[sk], 5, 420); sc.push(r.score);
 if (n < 30 || !r.finished || r.tossedPast || r.falls > 9) console.log(key, d.look, d.twist, "long", d.course.end.toFixed(0), "fin", r.finished, r.seconds.toFixed(0) + "s", "falls", r.falls, r.fellAt.join(","), "score", r.score, "past", r.tossedPast, "suns", d.course.suns); }
sc.sort((a, b) => a - b); console.log("score 25/50/75/90", [0.25, 0.5, 0.75, 0.9].map((q) => sc[Math.floor(q * (n - 1))]));
