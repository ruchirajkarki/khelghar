import { CODE_LENGTH, CODE_LETTERS } from "@khelghar/rmcs";

/** Codes of rooms open in this process. One server process for now. */
const inUse = new Set<string>();

export function claimCode(rng: () => number = Math.random): string {
  for (let tries = 0; tries < 1000; tries++) {
    let code = "";
    for (let i = 0; i < CODE_LENGTH; i++) {
      code += CODE_LETTERS[Math.floor(rng() * CODE_LETTERS.length)];
    }
    if (!inUse.has(code)) {
      inUse.add(code);
      return code;
    }
  }
  throw new Error("No free room codes");
}

export function releaseCode(code: string) {
  inUse.delete(code);
}
