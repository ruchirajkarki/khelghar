/** Who rides, and what makes each of them glad they came. */
export type Want = "over" | "air" | "close" | "fast" | "drop" | "low";

export interface Person {
  id: string;
  name: string;
  want: Want;
}

export const PEOPLE: Person[] = [
  { id: "nan", name: "Odile", want: "over" },
  { id: "kid", name: "Pip", want: "air" },
  { id: "teen", name: "Mars", want: "close" },
  { id: "clerk", name: "Mr Finch", want: "fast" },
  { id: "singer", name: "Madame Vale", want: "drop" },
  { id: "sailor", name: "Captain Oake", want: "low" },
];

export const NAN = 0;
export const KID = 1;
export const TEEN = 2;
export const CLERK = 3;
export const SINGER = 4;
export const SAILOR = 5;

/** A seat on the train. */
export interface Rider {
  who: number;
  /** 0 to 100. */
  joy: number;
  /** Seconds since something they like. */
  wait: number;
}

/** 1 polite clapping, 2 cheering, 3 on their feet. */
export const applause = (joy: number) => (joy >= 70 ? 3 : joy >= 35 ? 2 : 1);
