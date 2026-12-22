import { type Glyph, MEANINGS, type Meaning, meaningsOf, type Statement } from "./language";

/** Something the player heard, together with what they saw it mean. */
export interface Evidence {
  glyphs: Glyph[];
  meant: Statement;
}

/**
 * What each glyph could still mean after this evidence.
 *
 * This uses only which words turned up when, never word order, so a player
 * who hasn't guessed anything about the grammar can still get there. A glyph
 * can mean M only if it was heard exactly when M was seen. All glyphs have one
 * meaning each, so that test gives every reading that fits the evidence.
 */
export function candidates(evidence: readonly Evidence[]): Map<Glyph, Meaning[]> {
  const heardIn = (g: Glyph) => evidence.map((e) => (e.glyphs.includes(g) ? 1 : 0)).join("");
  const seenIn = (m: Meaning) =>
    evidence.map((e) => (meaningsOf(e.meant).includes(m) ? 1 : 0)).join("");
  return new Map(
    MEANINGS.map((_, g) => [g, MEANINGS.filter((m) => seenIn(m) === heardIn(g))] as const),
  );
}

/** Can these glyphs be read for certain from the evidence? */
export function canRead(evidence: readonly Evidence[], glyphs: readonly Glyph[]): boolean {
  const known = candidates(evidence);
  return glyphs.every((g) => known.get(g)?.length === 1);
}
