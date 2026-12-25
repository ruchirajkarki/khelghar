import type { Course } from "./course";
import { FLAG, type Track } from "./track";
import { DS, DT, G, TUNING as T } from "./tuning";

/** The finished coaster, ridden again: the same weight and the same gates, with nothing left to lay. */
export class Replay {
  readonly track: Track;
  readonly course: Course;
  d: number;
  v: number;
  time = 0;
  g = 1;
  done = false;
  readonly cars: number;
  private at: number;
  private boost = 0;

  constructor(course: Course, track: Track, cars: number) {
    this.course = course;
    this.track = track;
    this.cars = cars;
    this.d = (cars + 1) * T.carLength;
    this.at = Math.floor(this.d / DS);
    this.v = course.place.start.speed;
  }

  step() {
    const { track } = this;
    if (this.done) return;
    this.time += DT;
    let sum = 0;
    for (let i = 0; i < this.cars; i++) sum += track.slope(this.d - i * T.carLength);
    let a = (-G * sum) / this.cars - (T.roll + T.drag * this.v * this.v);
    if (this.boost > 0) {
      if (this.v < this.boost) a = Math.max(a, 0) + 17;
      else this.boost = 0;
    }
    const i0 = Math.min(track.n - 1, Math.floor(this.d / DS));
    const home = (track.flag[i0] & FLAG.STATION) !== 0;
    if (home) {
      const left = track.end - 34 - this.d;
      if (left < 34 && this.v > 5)
        a = -Math.min((this.v * this.v * 0.575) / Math.max(left, 0.5), 30);
      if (this.v < 5) a = left > 1 ? (5 - this.v) * 2 : -8;
    }
    this.v = Math.min(T.topSpeed, this.v + a * DT);
    if (!home) this.v = Math.max(T.driveSpeed, this.v);
    else this.v = Math.max(0, this.v);
    this.d += this.v * DT;
    const i1 = Math.min(track.n - 1, Math.floor(this.d / DS));
    for (let i = this.at + 1; i <= i1; i++) {
      if (track.flag[i] & FLAG.GATE) {
        const mark = track.mark[i];
        const gate = this.course.place.gates[(mark >> 1) - 1];
        if (gate) this.boost = Math.max(this.v, gate.speed * (mark & 1 ? 1 : 0.85));
      }
    }
    this.at = i1;
    this.g = track.feel(i1, this.v);
    if (home && (this.v < 0.4 || this.d > track.end - 34.5)) this.done = true;
  }
}
