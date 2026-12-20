/**
 * One song being played in this browser: the music, one or two local
 * dancers' runs (solo, or a dance-off on one screen), and for an online
 * dance-off the other dancer's moves as the server reports them.
 * Rules come from @khelghar/mask-dance; drawing from StageView.
 */
import {
  accuracy,
  advance,
  buildChart,
  createRun,
  type DancerLive,
  type Difficulty,
  finish,
  getSong,
  type HitEvent,
  type Lane,
  type Note,
  type Run,
  type RunSummary,
  songLength,
  stepMs,
  summarize,
  tap,
} from "@khelghar/mask-dance";
import type { DanceAudio } from "./audio";
import type { StageView } from "./stage-view";

export interface DancerStats {
  score: number;
  combo: number;
  crowd: number;
  accuracy: number;
}

export interface SessionOpts {
  songId: string;
  difficulty: Difficulty;
  /** Names of the dancers on stage (1 or 2). */
  names: string[];
  /** Which dancers are played in this browser (the rest are remote). */
  local: boolean[];
  audio: DanceAudio;
  view: StageView;
  /** HUD numbers, a few times a second. */
  onStats(stats: DancerStats[]): void;
  /** The song is over; summaries for the local dancers (null for remote). */
  onEnd(results: (RunSummary | null)[]): void;
  /** Every local tap, in song ms (online play sends these to the server). */
  onTap?(dancer: number, lane: Lane, t: number): void;
}

/** Notes take this long to cross the track. */
const WINDOW_MS: Record<Difficulty, number> = { easy: 2200, normal: 1750 };

export class Session {
  readonly chart: Note[];
  readonly runs: (Run | null)[];
  private remote: DancerStats[];
  private remoteSeq: number[];
  private raf = 0;
  private lastStats = 0;
  private ended = false;
  private readonly length: number;
  private readonly beatMs: number;

  constructor(private opts: SessionOpts) {
    const song = getSong(opts.songId);
    this.chart = buildChart(song, opts.difficulty);
    this.length = songLength(song);
    this.beatMs = stepMs(song) * 4;
    this.runs = opts.local.map((l) => (l ? createRun(this.chart) : null));
    this.remote = opts.names.map(() => ({ score: 0, combo: 0, crowd: 50, accuracy: 100 }));
    this.remoteSeq = opts.names.map(() => 0);
    opts.view.setup({
      dancers: opts.names.length,
      names: opts.names,
      tracks: this.runs.flatMap((r, i) =>
        r ? [{ name: opts.names[i], notes: this.chart, results: r.results }] : [],
      ),
      windowMs: WINDOW_MS[opts.difficulty],
    });
  }

  start(delayMs: number) {
    this.opts.audio.start(this.opts.songId, delayMs);
    this.loop();
  }

  stop() {
    cancelAnimationFrame(this.raf);
    this.opts.audio.stop();
    this.opts.view.stopSong();
    this.ended = true;
  }

  /** A local dancer taps a lane. */
  tap(dancer: number, lane: Lane) {
    const run = this.runs[dancer];
    if (!run || this.ended) return;
    const t = this.opts.audio.songTime();
    if (t < -500) return;
    const { missed, hit } = tap(run, lane, t);
    this.show(dancer, missed);
    if (hit) this.show(dancer, [hit]);
    this.opts.audio.tapSound(lane, !!hit && hit.judgment !== "miss");
    this.opts.onTap?.(dancer, lane, t);
  }

  /** The server's latest numbers for a remote dancer. */
  remoteUpdate(dancer: number, live: DancerLive | null) {
    if (!live) return;
    this.remote[dancer] = {
      score: live.score,
      combo: live.combo,
      crowd: live.crowd,
      accuracy: live.accuracy,
    };
    if (live.last && live.last.seq !== this.remoteSeq[dancer]) {
      this.remoteSeq[dancer] = live.last.seq;
      this.opts.view.dance(dancer, live.last.move, live.last.judgment, "drum", live.combo);
    }
  }

  private show(dancer: number, events: HitEvent[]) {
    for (const e of events) this.opts.view.dance(dancer, e.move, e.judgment, e.lane, e.combo);
  }

  private stats(): DancerStats[] {
    return this.runs.map((r, i) =>
      r
        ? { score: r.score, combo: r.combo, crowd: Math.round(r.crowd), accuracy: accuracy(r) }
        : this.remote[i],
    );
  }

  private loop = () => {
    if (this.ended) return;
    const t = this.opts.audio.songTime();
    this.runs.forEach((r, i) => {
      if (r) this.show(i, advance(r, t));
    });
    const stats = this.stats();
    this.opts.view.frame(
      t,
      this.beatMs,
      stats.map((s) => s.crowd),
    );
    const now = performance.now();
    if (now - this.lastStats > 120) {
      this.lastStats = now;
      this.opts.onStats(stats);
    }
    if (t > this.length + 800) {
      this.runs.forEach((r, i) => r && this.show(i, finish(r)));
      this.opts.onStats(this.stats());
      this.ended = true;
      this.opts.view.stopSong();
      this.opts.onEnd(this.runs.map((r) => (r ? summarize(r) : null)));
      return;
    }
    this.raf = requestAnimationFrame(this.loop);
  };
}
